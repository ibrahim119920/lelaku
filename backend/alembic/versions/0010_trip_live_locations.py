"""trip live locations

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "trip_locations",
        sa.Column("trip_id", sa.Uuid(), sa.ForeignKey("trips.trip_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("accuracy_m", sa.Float(), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("lat BETWEEN -90 AND 90", name="live_lat_range"),
        sa.CheckConstraint("lng BETWEEN -180 AND 180", name="live_lng_range"),
        sa.CheckConstraint("accuracy_m IS NULL OR accuracy_m >= 0", name="live_accuracy_non_negative"),
    )


def downgrade() -> None:
    op.drop_table("trip_locations")
