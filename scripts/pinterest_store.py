"""Persist a rotated refresh grant before starting any reporting requests."""
from cryptography.fernet import Fernet
from .pinterest_auth import exchange


def access(db, config):
    cipher = Fernet(config["encryption_key"].encode("ascii"))
    with db.transaction():
        row = db.execute(
            "select ciphertext from ll_private.ll_pinterest_auth where singleton for update"
        ).fetchone()
        if not row:
            raise ValueError("PINTEREST_NOT_INITIALIZED")
        refresh = cipher.decrypt(row[0].encode("ascii")).decode("utf8")
        grant = exchange(config["client_id"], config["client_secret"], refresh_token=refresh)
        sealed = cipher.encrypt(grant["refresh_token"].encode("utf8")).decode("ascii")
        result = db.execute(
            "update ll_private.ll_pinterest_auth set ciphertext=%s,updated_at=clock_timestamp() where singleton",
            (sealed,),
        )
        if result.rowcount != 1:
            raise RuntimeError("PINTEREST_ROTATION")
    return grant["access_token"]
