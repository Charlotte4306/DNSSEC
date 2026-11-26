"""Local DNSSEC dashboard and API. Start one process without a reloader."""
import argparse
from contextlib import contextmanager
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from flask import Flask, Response, jsonify, request, render_template
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from dashboard.config import EVIDENCE_ROOT, REPO_ROOT, TARGET
from lab.topology import ADDRESSES
from dashboard.services.docker_runner import APIError, DockerRunner
from dashboard.services.evidence_service import EvidenceStore
from dashboard.services.scenario_service import LabService
from dashboard.services.job_service import JobManager
from dashboard.services.setup_service import SetupService
from dashboard.services.terminal_service import TerminalService, catalog


def create_app(runner=None, evidence_root=None):
    app = Flask(__name__, static_folder="static", template_folder="templates")
    app.config.update(MAX_CONTENT_LENGTH=4096, JSON_SORT_KEYS=False)
    # The public backend binds loopback and trusts one Caddy for scheme only.
    public_hosts = {value.strip().lower() for value in os.environ.get("DNSSEC_PUBLIC_HOSTS", "").split(",") if value.strip()}
    allowed_hosts = {"127.0.0.1", "localhost", "::1"} | public_hosts
    if os.environ.get("DNSSEC_BEHIND_PROXY") == "1":
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=0, x_proto=1, x_host=0, x_port=0, x_prefix=0)
    service = LabService(runner or DockerRunner(), EvidenceStore(evidence_root or EVIDENCE_ROOT))
    app.extensions["lab"] = service
    jobs = JobManager(service)
    app.extensions["jobs"] = jobs

    @app.before_request
    def local_requests_only():
        host = urlsplit("http://" + request.host).hostname
        if host not in allowed_hosts:
            raise APIError("INVALID_HOST", "Hostname không nằm trong cấu hình được phép.", 403)
        if request.method == "POST":
            origin = request.headers.get("Origin")
            if origin and origin != request.host_url.rstrip("/"):
                raise APIError("INVALID_ORIGIN", "Chỉ chấp nhận thao tác cùng origin.", 403)
            if request.headers.get("Sec-Fetch-Site") == "cross-site":
                raise APIError("INVALID_ORIGIN", "Không nhận thao tác từ website khác.", 403)
            if not request.is_json:
                raise APIError("JSON_REQUIRED", "Gửi Content-Type: application/json và JSON object.", 415)

    @app.after_request
    def headers(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.errorhandler(APIError)
    def api_error(exc):
        return jsonify(error={"code": exc.code, "message": exc.message, "details": exc.details}), exc.status

    @app.errorhandler(HTTPException)
    def http_error(exc):
        return jsonify(error={"code": exc.name.upper().replace(" ", "_"), "message": exc.description}), exc.code

    @app.errorhandler(Exception)
    def internal_error(exc):
        app.logger.exception("Dashboard operation failed")
        return jsonify(error={"code": "INTERNAL_ERROR", "message": "Backend gặp lỗi; xem terminal. Không có kết quả mới được xác nhận."}), 500

    def body(allowed=()):
        data = request.get_json()
        if not isinstance(data, dict) or set(data) - set(allowed):
            raise APIError("INVALID_INPUT", "JSON phải là object và chỉ chứa các trường được phép.", 400)
        return data

    @app.get("/")
    def index():
        return render_template("index.html", lab_addresses=ADDRESSES)

    @app.get("/api/setup")
    def setup_snapshot():
        return jsonify(SetupService(service).inspect())

    @app.get("/api/health")
    def health():
        value = service.runner.health()
        return jsonify(value), 200 if value["ready"] else 503

    @app.get("/api/state")
    def state():
        value = service.state()
        value["active_job_id"] = jobs.active
        return jsonify(value)

    @app.post("/api/scenario")
    def scenario():
        data = body({"action"})
        if data.get("action") not in ("baseline", "attack", "recovery"):
            raise APIError("INVALID_SCENARIO", "action phải là baseline, attack hoặc recovery.", 400)
        return jsonify(service.scenario(data["action"]))

    @app.post("/api/run")
    def run():
        data = body({"target"})
        if data.get("target", TARGET) != TARGET:
            raise APIError("INVALID_TARGET", "Chỉ nhận www.demo.test.", 400)
        return jsonify(service.run())

    @app.post("/api/jobs")
    def start_job():
        data = body({"action", "target"})
        if data.get("action") not in ("baseline", "attack", "recovery") or data.get("target", TARGET) != TARGET:
            raise APIError("INVALID_JOB", "Chỉ nhận kịch bản lab và www.demo.test.", 400)
        return jsonify(jobs.start(data["action"])), 202

    @app.get("/api/jobs/<job_id>")
    def job_progress(job_id):
        cursor = request.args.get("after", "0")
        if len(cursor)>3 or not cursor.isascii() or not cursor.isdigit():
            raise APIError("INVALID_CURSOR", "Cursor không hợp lệ.", 400)
        return jsonify(jobs.get(job_id, int(cursor)))

    @app.get("/api/terminal/commands")
    def terminal_commands():
        return jsonify(source="live", commands=catalog())

    @app.post("/api/terminal/run")
    def terminal_run():
        data = body({"command_id", "command"})
        if ("command" in data) == ("command_id" in data):
            raise APIError("INVALID_INPUT", "Gửi một trường command chứa lệnh đã nhập.", 400)
        return jsonify(TerminalService(service).run(data.get("command", data.get("command_id"))))

    @app.post("/api/proof")
    def proof():
        body()
        return jsonify(service.proof())

    @app.get("/api/runs/<run_id>")
    def result(run_id):
        return jsonify(service.store.get(run_id))

    @app.get("/api/runs/<run_id>/integrity")
    def integrity(run_id):
        return jsonify(service.store.integrity(run_id))

    @app.get("/api/runs/<run_id>/preview/<branch>")
    def preview(run_id, branch):
        response = Response(service.store.preview(run_id, branch), content_type="text/html; charset=utf-8")
        response.headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
        return response

    return app


@contextmanager
def single_server():
    """One CLI server per checkout, including different ports. No reloader/workers."""
    lock_file = REPO_ROOT / "evidence" / "dashboard-api.lock"
    lock_file.parent.mkdir(parents=True, exist_ok=True)
    handle = lock_file.open("a+b")
    try:
        if handle.tell() == 0:
            handle.write(b"0"); handle.flush()
        handle.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError("API server đang chạy cho checkout này. Dừng server cũ trước.") from exc
        yield
    finally:
        handle.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    with single_server():
        create_app().run(host="127.0.0.1", port=args.port, debug=False, use_reloader=False, threaded=True)
