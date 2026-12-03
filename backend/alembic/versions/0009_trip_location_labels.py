"""trip location labels

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("origin_label", sa.String(length=500), nullable=True))
    op.add_column("trips", sa.Column("destination_label", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("trips", "destination_label")
    op.drop_column("trips", "origin_label")
