"""One deterministic step for adapters that cannot expose a local gh session."""
import sys
from dot_swarm import Hub, digest, dump, json, require, run


class Step(BaseException):
    pass


class Relay(Hub):
    def __init__(self, request):
        self.replies = iter(request["replies"])
        super().__init__(request["repo"])

    def api(self, path, payload=None, method="POST"):
        req = dict(path=path, payload=payload, method=method if payload is not None else "GET")
        cached = next(self.replies, None)
        if cached is None:
            raise Step({"request": req, "key": digest(req)})
        require(cached["key"] == digest(req), "non-deterministic replay")
        return cached["value"]


def step(request):
    try:
        return {"result": run(Relay(request), request["action"], request.get("data"),
                              request.get("apply") is True, policy=request.get("policy"))}
    except ValueError as exc:
        if request["action"] != "receive":
            raise
        return {"refused": str(exc)}
    except Step as s:
        return s.args[0]


if __name__ == "__main__":
    print(dump(step(json.load(sys.stdin))))
