"""Safe subprocess runner with timeouts, cancellation polling, and real-time output streaming."""

import os
import signal
import subprocess
import time
from typing import Callable, List, Optional


class ConversionCancelledError(RuntimeError):
    """Raised when a user cancels an active conversion job."""


class ConversionTimeoutError(TimeoutError):
    """Raised when a conversion command exceeds its configured timeout."""


class ConversionExecutionError(RuntimeError):
    """Raised when an external conversion engine returns a non-zero exit code."""


def run_command(
    cmd: List[str],
    timeout: int = 300,
    cwd: Optional[str] = None,
    env: Optional[dict] = None,
    on_line: Optional[Callable[[str], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
    stream_stderr: bool = False,
) -> subprocess.CompletedProcess:
    """Execute a command safely (shell=False) with timeout and cancellation support."""
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)

    # Always avoid shell interpolation to prevent command injection
    start = time.monotonic()
    stderr_target = subprocess.PIPE
    stdout_target = subprocess.PIPE

    if on_line is None:
        proc = subprocess.Popen(
            cmd,
            stdout=stdout_target,
            stderr=stderr_target,
            text=True,
            cwd=cwd,
            env=merged_env,
            preexec_fn=os.setsid if os.name != "nt" else None,
        )
        while True:
            if is_cancelled and is_cancelled():
                _terminate_process(proc)
                raise ConversionCancelledError("Conversion cancelled by user.")
            if time.monotonic() - start > timeout:
                _terminate_process(proc)
                raise ConversionTimeoutError(f"Conversion timed out after {timeout} seconds.")
            ret = proc.poll()
            if ret is not None:
                stdout, stderr = proc.communicate()
                if ret != 0:
                    raise ConversionExecutionError(
                        f"Command failed ({Path_basename(cmd[0])}, code {ret}): {(stderr or stdout or '').strip()[:600]}"
                    )
                return subprocess.CompletedProcess(cmd, ret, stdout, stderr)
            time.sleep(0.15)
    else:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.STDOUT if stream_stderr else subprocess.PIPE,
            stderr=subprocess.PIPE if not stream_stderr else subprocess.DEVNULL,
            text=True,
            bufsize=1,
            cwd=cwd,
            env=merged_env,
            preexec_fn=os.setsid if os.name != "nt" else None,
        )
        collected_lines: List[str] = []
        assert proc.stdout is not None
        for line in proc.stdout:
            if is_cancelled and is_cancelled():
                _terminate_process(proc)
                raise ConversionCancelledError("Conversion cancelled by user.")
            if time.monotonic() - start > timeout:
                _terminate_process(proc)
                raise ConversionTimeoutError(f"Conversion timed out after {timeout} seconds.")
            stripped = line.strip()
            if stripped:
                collected_lines.append(stripped)
                if len(collected_lines) > 80:
                    collected_lines.pop(0)
                on_line(stripped)

        proc.wait(timeout=10)
        stderr_out = proc.stderr.read() if proc.stderr else ""
        if proc.returncode != 0:
            tail = stderr_out.strip() or "\n".join(collected_lines[-10:])
            raise ConversionExecutionError(
                f"Command failed ({Path_basename(cmd[0])}, code {proc.returncode}): {tail[:600]}"
            )
        return subprocess.CompletedProcess(cmd, proc.returncode, "\n".join(collected_lines), stderr_out)


def _terminate_process(proc: subprocess.Popen) -> None:
    try:
        if os.name != "nt":
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        else:
            proc.terminate()
        proc.wait(timeout=3)
    except Exception:
        try:
            if os.name != "nt":
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
            else:
                proc.kill()
        except Exception:
            pass


def Path_basename(name: str) -> str:
    return os.path.basename(name)
