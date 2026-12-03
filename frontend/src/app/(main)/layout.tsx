import type { ReactNode } from "react";

import BottomNav from "@/components/layout/bottom-nav";

export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-frame">
      <div className="app-shell">
        {children}
        <BottomNav />
      </div>
    </div>
  );
}
