"""Signal one analysis to stop without interrupting other uploads."""

import subprocess
import threading


class AnalysisStopped(Exception):
    pass


# Each worker can only see the stop signal for its own current task.
worker = threading.local()


def check_stopped():
    signal = getattr(worker, "stop", None)
    if signal is not None and signal.is_set():
        raise AnalysisStopped()


def run_command(command, *, capture_output, timeout=None, **options):
    """Stop this job's FFmpeg process promptly, including during a long export."""
    if getattr(worker, "stop", None) is None:
        return subprocess.run(command, capture_output=capture_output, timeout=timeout, **options)

    from time import monotonic

    check_stopped()
    start = monotonic()
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **options) as process:
        try:
            while True:
                check_stopped()
                try:
                    output, error = process.communicate(timeout=0.25)
                    return subprocess.CompletedProcess(command, process.returncode, output, error)
                except subprocess.TimeoutExpired:
                    if timeout is not None and monotonic() - start >= timeout:
                        raise
        finally:
            if process.poll() is None:
                process.kill()
                process.communicate()
