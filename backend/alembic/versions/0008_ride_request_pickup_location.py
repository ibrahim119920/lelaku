"""ride request pickup coordinates

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Nullable: request lama dan request yang hanya berisi teks tetap valid.
    op.add_column("ride_requests", sa.Column("pickup_lat", sa.Float(), nullable=True))
    op.add_column("ride_requests", sa.Column("pickup_lng", sa.Float(), nullable=True))
    op.create_check_constraint(
        op.f("ck_ride_requests_pickup_location_valid"),
        "ride_requests",
        "(pickup_lat IS NULL AND pickup_lng IS NULL) OR "
        "(pickup_lat BETWEEN -90 AND 90 AND pickup_lng BETWEEN -180 AND 180)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_ride_requests_pickup_location_valid"), "ride_requests", type_="check")
    op.drop_column("ride_requests", "pickup_lng")
    op.drop_column("ride_requests", "pickup_lat")
