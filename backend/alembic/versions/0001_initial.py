from alembic import op
from db import Base

revision = "0001"
down_revision = None


def upgrade():
    con = op.get_bind()
    Base.metadata.create_all(con)
    if con.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        op.execute("ALTER TABLE items ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE items FORCE ROW LEVEL SECURITY")
        op.execute(
            "CREATE POLICY farm_owner ON items USING (owner=current_setting('farm.owner',true)) WITH CHECK (owner=current_setting('farm.owner',true))"
        )


def downgrade():
    Base.metadata.drop_all(op.get_bind())
