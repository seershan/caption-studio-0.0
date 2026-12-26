from contextvars import ContextVar
from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker, declarative_base

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "newcaps.db"
SQLALCHEMY_DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Tracks the authenticated user ID for the current HTTP request
CURRENT_USER_ID: ContextVar[str | None] = ContextVar("current_user_id", default=None)


@event.listens_for(Session, "before_flush")
def _attach_owner_id(session, flush_context, instances):
    uid = CURRENT_USER_ID.get()
    if not uid:
        return
    for obj in session.new:
        if hasattr(obj, "owner_id") and getattr(obj, "owner_id", None) is None:
            obj.owner_id = uid


def run_migrations() -> None:
    """Create new tables and non-destructively add new columns to existing SQLite tables."""
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        for table in ("projects", "presets", "templates"):
            cols = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            if cols and "owner_id" not in cols:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN owner_id VARCHAR"))
                conn.execute(
                    text(
                        f"CREATE INDEX IF NOT EXISTS ix_{table}_owner_id ON {table} (owner_id)"
                    )
                )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()