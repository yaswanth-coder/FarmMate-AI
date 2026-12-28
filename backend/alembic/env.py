from alembic import context
from db import engine, Base

with engine.begin() as conn:
    context.configure(connection=conn, target_metadata=Base.metadata)
    context.run_migrations()
