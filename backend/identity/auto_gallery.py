"""Private match references. No automatic name is fed back into event detection."""

import logging
from pathlib import Path
from uuid import UUID

import cv2
import numpy as np

from analysis_control import check_stopped
from scorer_identifier.jersey_reader import JerseyReader
from .embedder import body_crop
from .gallery import GALLERY_DIR, PlayerGallery
from .posterior import LINK_MARGIN, LINK_SIMILARITY, UNKNOWN_SIMILARITY

# Bound memory, extra OCR work and the number of pictures saved for each shirt.
MAX_TRACKS = 32
EXTRA_OCR_CALLS = 24
MAX_PHOTOS = 3
MIN_CONFIDENCE = 0.80
AUTO_ROOT = Path(GALLERY_DIR) / "_automatic"


def match_folder(match_key):
    # Only server-generated job and batch IDs may name a private folder.
    key = str(UUID(str(match_key)))
    folder = AUTO_ROOT / key
    if AUTO_ROOT.resolve() != AUTO_ROOT.parent.resolve() / AUTO_ROOT.name or folder.resolve() != AUTO_ROOT.resolve() / key:
        raise ValueError("Invalid automatic gallery path")
    return folder


def remove_gallery(match_key):
    import shutil

    if not match_key:
        return
    try:
        folder = match_folder(match_key)
        if folder.is_dir():
            shutil.rmtree(folder)
    except ValueError:
        # Old records may lack an upload UUID and cannot own a gallery.
        return
    except OSError as error:
        logging.warning("Could not remove automatic references: %s", error)


def confirmed_frames(candidates):
    """Two independent frames must agree. Multiple OCR attempts on one frame count once."""
    votes = {}
    for candidate in candidates:
        text = candidate.text.strip()
        if candidate.confidence < MIN_CONFIDENCE:
            continue
        if text.isascii() and text.isdigit() and len(text) <= 2:
            votes.setdefault(int(text), set()).add(candidate.frame_number)
    if len(votes) != 1:
        return None, set()
    number, frames = next(iter(votes.items()))
    if len(frames) < 2:
        return None, set()
    return number, frames


class AutomaticGallery:
    def __init__(self, teams, squads):
        self.teams = teams
        self.squads = squads
        self.samples = {}
        self.confirmed = {}
        self.references = {}
        self.shirt_reads = {}
        self.blocked = set()
        self.failed = False

    def observe(self, frame_number, frame, players, store):
        """Pair the existing best shirt crops with small full-body images from those frames."""
        if self.failed:
            return
        try:
            for track_id, player in players.items():
                track_id = int(track_id)
                state = store.get(track_id)
                if not state or state.team_confidence < MIN_CONFIDENCE or not state.team_id:
                    continue
                if track_id in self.blocked or player.get("role") == "goalkeeper":
                    continue
                if track_id in self.samples and self.samples[track_id][0] != state.team_id:
                    # A track that changed team cannot safely teach future clips.
                    self.blocked.add(track_id)
                    del self.samples[track_id]
                    continue
                recent = {c.frame_number: c for c in state.recent_crops}
                if frame_number not in recent:
                    continue
                shirt = recent[frame_number]
                if shirt.quality < 0.30 or shirt.rear_facing_score < 0.5:
                    continue
                crop = body_crop(frame, player["bbox"])
                if crop is None or crop.shape[0] <= crop.shape[1]:
                    continue
                if track_id not in self.samples and len(self.samples) >= MAX_TRACKS:
                    weakest = min(self.samples, key=self.quality)
                    if shirt.quality <= self.quality(weakest):
                        continue
                    del self.samples[weakest]
                # Keep at most the same few frames that the shirt reader keeps.
                _, _, old = self.samples.get(track_id, (None, None, {}))
                frames = {n: pair for n, pair in old.items() if n in recent}
                frames[frame_number] = (shirt, cv2.resize(crop, (128, 256)))
                self.samples[track_id] = (state.team_id, state, frames)
        except Exception:
            self.failed = True
            logging.exception("Skipping automatic player references for this clip")

    def quality(self, track_id):
        frames = self.samples[track_id][2]
        return max(shirt.quality for shirt, image in frames.values())

    def collect(self, match_key, model, engine):
        """Run only after the event pipeline has finished, with its own OCR budget."""
        if self.failed or model is None:
            return {"status": "unavailable", "images_added": 0}
        gallery = PlayerGallery(str(match_folder(match_key)))
        reader = JerseyReader(engine=engine, max_ocr_calls=EXTRA_OCR_CALLS, max_crops=4)
        added = 0
        changed = set()
        for track_id in sorted(self.samples, key=self.quality, reverse=True):
            check_stopped()
            team_id, state, frames = self.samples[track_id]
            if len(frames) < 2 or team_id != state.team_id or team_id not in self.teams:
                continue
            reads = state.jersey_candidates
            if not reads and engine is not None and reader._ocr_calls < EXTRA_OCR_CALLS:
                shirts = [shirt for shirt, image in frames.values()]
                reads = reader.read(shirts, track_id).candidates
            self.shirt_reads[track_id] = reads
            number, votes = confirmed_frames(reads)
            if not number or state.jersey_number not in (None, number):
                continue
            pictures = [image for n, (shirt, image) in frames.items() if n in votes]
            if len(pictures) < 2:
                continue
            roster = [p for p in self.squads.get(team_id, []) if str(p.get("jersey_no")) == str(number)]
            if len(roster) != 1 or not roster[0].get("name"):
                continue
            self.confirmed[track_id] = (team_id, number)
            name = roster[0]["name"]
            team = self.teams[team_id]
            count = self.save_verified(gallery, model, team, number, name, pictures)
            if count:
                changed.add(team)
                added += count

        for team in changed:
            check_stopped()
            # This is the same OSNet cache format used by manual player photos.
            gallery.team_prototypes(team, model)
        return {"status": "complete", "images_added": added, "extra_ocr_calls": reader._ocr_calls}

    def match_holder(self, team, track, model, match_key):
        """A single shirt reading needs two supporting OSNet views of this same team."""
        if self.failed or track not in self.samples:
            return None
        side, state, frames = self.samples[track]
        if team != side or state.team_id != team or len(frames) < 2:
            return None
        candidates = self.shirt_reads.get(track, state.jersey_candidates)
        reads = {int(c.text) for c in candidates or []
                 if c.confidence >= MIN_CONFIDENCE and c.text.isdigit() and c.text.isascii()}
        if state.jersey_number and (state.jersey_confidence or 0) >= MIN_CONFIDENCE:
            reads.add(int(state.jersey_number))
        if len(reads) != 1:
            return None
        number = next(iter(reads))
        if team not in self.references:
            saved = PlayerGallery(str(match_folder(match_key)))
            self.references[team] = saved.team_prototypes(self.teams[team], model)
        refs = self.references[team]
        if refs is None or number not in refs.jerseys:
            return None
        index = refs.jerseys.index(number)
        pictures = [photo for shirt, photo in frames.values()][:MAX_PHOTOS]
        votes = 0
        for vector in model.embed(pictures):
            scores = refs.prototypes @ vector
            others = np.delete(scores, index)
            if scores[index] >= LINK_SIMILARITY and (not others.size or scores[index] - others.max() >= LINK_MARGIN):
                votes += 1
        if votes >= 2:
            return number
        return None

    @staticmethod
    def save_verified(gallery, model, team, number, name, pictures):
        # Reuse confirmed photos from earlier clips of this match only.
        existing = next((p for p in gallery.members(team) if p["jersey_no"] == number), None)
        paths = existing["images"] if existing else []
        if len(paths) >= MAX_PHOTOS or (existing and existing["name"] != name):
            return 0
        previous = [cv2.imread(path) for path in paths]
        if any(image is None for image in previous):
            return 0
        vectors = model.embed(previous + pictures)
        if not np.isfinite(vectors).all():
            return 0
        # Reject a different-looking track. Appearance alone never supplies a name.
        keep = []
        accepted = list(vectors[:len(paths)])
        threshold = LINK_SIMILARITY if paths else UNKNOWN_SIMILARITY
        for image, vector in zip(pictures, vectors[len(paths):]):
            if accepted:
                similarity = max(float(known @ vector) for known in accepted)
                if similarity < threshold or similarity > 0.9999:
                    continue
            keep.append(image)
            accepted.append(vector)
        if not paths and len(keep) < 2:
            return 0
        if not keep:
            return 0
        return len(gallery.enroll(team, number, name, keep[:MAX_PHOTOS - len(paths)]))
