"""Run video jobs one at a time and reuse loaded models across uploads."""

from concurrent.futures import Future, ThreadPoolExecutor, wait
from pathlib import Path
from threading import Event, Lock
from typing import Callable

from analysis_control import AnalysisStopped, check_stopped, worker


class SerialJobQueue:
    def __init__(self) -> None:
        # A single worker starts the next video when the current job finishes.
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="footy-cv")
        self._tasks = {}
        self._lock = Lock()

    def submit(self, function: Callable, *args, **kwargs) -> Future:
        # The first argument to each task is its video ID or batch ID.
        key = args[0] if args else None
        stop = Event()

        def run():
            worker.stop = stop
            try:
                check_stopped()
                return function(*args, **kwargs)
            except AnalysisStopped:
                return None
            finally:
                del worker.stop

        with self._lock:
            task = self._executor.submit(run)
            self._tasks[task] = (key, stop)
        task.add_done_callback(self._forget)
        return task

    def _forget(self, task):
        with self._lock:
            self._tasks.pop(task, None)

    def stop(self, ids):
        # Cancel queued work. Wait only for this upload's running worker to
        # release the video before removing its files.
        selected = []
        with self._lock:
            for task, (key, signal) in self._tasks.items():
                if key in ids:
                    signal.set()
                    selected.append(task)
        for task in selected:
            if not task.cancel():
                wait([task])


class ModelCache:
    """Load each model on its first request. The lock prevents duplicate loads."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._models: dict[str, object] = {}
        self._ocr = None
        self._ocr_attempted = False

    def yolo(self, path: str | Path):
        check_stopped()
        key = str(Path(path).resolve())
        with self._lock:
            if key not in self._models:
                from ultralytics import YOLO

                self._models[key] = YOLO(key)
            return self._models[key]

    def spotting(self):
        """The action-spotting model, or None when its weights or timm are missing."""
        check_stopped()
        with self._lock:
            if "spotting" not in self._models:
                try:
                    from spotting import load_spotting_bundle

                    self._models["spotting"] = load_spotting_bundle()
                except Exception as error:  # optional model: a corrupt file must not fail jobs
                    print(f"Spotting model unavailable: {error}")
                    self._models["spotting"] = None
            return self._models["spotting"]

    def reid(self):
        """The player re-identification embedder, or None when its weights are missing."""
        check_stopped()
        with self._lock:
            if "reid" not in self._models:
                try:
                    from identity import ReidEmbedder

                    self._models["reid"] = ReidEmbedder.load()
                except Exception as error:  # optional model: a corrupt file must not fail jobs
                    print(f"Re-identification model unavailable: {error}")
                    self._models["reid"] = None
            return self._models["reid"]

    def whisper(self):
        """The commentary speech-to-text model, or None when unavailable."""
        check_stopped()
        with self._lock:
            if "whisper" not in self._models:
                try:
                    from commentary import load_whisper

                    self._models["whisper"] = load_whisper()
                except Exception as error:  # optional model: a missing download must not fail jobs
                    print(f"Commentary model unavailable: {error}")
                    self._models["whisper"] = None
            return self._models["whisper"]

    def paddle_ocr(self):
        check_stopped()
        with self._lock:
            if self._ocr is not None or self._ocr_attempted:
                return self._ocr

            self._ocr_attempted = True
            from scorer_identifier import JerseyReader

            reader = JerseyReader(debug_dir=None)
            if not reader._ensure_engine():
                return None
            self._ocr = reader.engine
            return self._ocr


job_queue = SerialJobQueue()
model_cache = ModelCache()
