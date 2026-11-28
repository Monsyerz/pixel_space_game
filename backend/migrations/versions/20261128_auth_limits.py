"""Add persistent authentication rate limits."""

import sqlalchemy as sa
from alembic import op

revision = "20261128_auth_limits"
down_revision = "20261128_initial"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "auth_limits",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("expires", sa.BigInteger(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
    )
    op.create_index("ix_auth_limits_expires", "auth_limits", ["expires"])


def downgrade():
    op.drop_table("auth_limits")
