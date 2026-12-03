import Link from "next/link";
import type { ReactNode } from "react";

import Icon from "@/components/ui/icon";

type VehicleShellProps = {
  title: string;
  backHref: string;
  children: ReactNode;
};

export default function VehicleShell({ title, backHref, children }: VehicleShellProps) {
  return (
    <main className="vehicle-page">
      <header className="vehicle-top">
        <Link className="vehicle-back" href={backHref} aria-label="Kembali">
          <Icon name="back" />
        </Link>
        <h1>{title}</h1>
        <span aria-hidden="true" />
      </header>
      <div className="vehicle-body">{children}</div>
    </main>
  );
}