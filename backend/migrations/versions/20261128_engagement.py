"""Add run facts, engagement rewards, and private-by-default rankings."""

import sqlalchemy as sa
from alembic import op

revision = "20261128_engagement"
down_revision = "20261128_auth_limits"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("players", sa.Column("leaderboard_opt_in", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("runs", sa.Column("starter", sa.String(16)))
    op.create_table(
        "run_summaries",
        sa.Column("run_id", sa.String(32), sa.ForeignKey("runs.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("player_id", sa.String(32), sa.ForeignKey("players.id", ondelete="CASCADE"), nullable=False),
        sa.Column("finished", sa.BigInteger(), nullable=False),
        sa.Column("starter", sa.String(16)),
        *(sa.Column(name, sa.Integer(), nullable=False)
          for name in ("survival", "distance", "kills", "bosses", "xp", "score", "combat_coins")),
    )
    op.create_index("ix_run_summaries_player_finished", "run_summaries", ["player_id", "finished"])
    op.create_index("ix_run_summaries_finished", "run_summaries", ["finished"])
    op.create_table(
        "run_evolutions",
        sa.Column("run_id", sa.String(32), sa.ForeignKey("run_summaries.run_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("weapon", sa.String(16), primary_key=True),
    )
    op.create_table(
        "engagement_rewards",
        sa.Column("player_id", sa.String(32), sa.ForeignKey("players.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("awarded", sa.BigInteger(), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("coins", sa.Integer(), nullable=False),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("run_summaries.run_id", ondelete="SET NULL")),
    )


def downgrade():
    op.drop_table("engagement_rewards")
    op.drop_table("run_evolutions")
    op.drop_table("run_summaries")
    op.drop_column("runs", "starter")
    op.drop_column("players", "leaderboard_opt_in")
