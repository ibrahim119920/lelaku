import type { ReactNode } from "react";

import Icon, { type IconName } from "@/components/ui/icon";

type StateMessageProps = {
  icon: IconName;
  title: string;
  description: ReactNode;
  tone?: "neutral" | "error";
  action?: ReactNode;
  note?: ReactNode;
};

export default function StateMessage({
  icon,
  title,
  description,
  tone = "neutral",
  action,
  note,
}: StateMessageProps) {
  return (
    <div className={`state-message ${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="state-message-icon">
        <Icon name={icon} size={28} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
      {note ? <p className="state-note">{note}</p> : null}
    </div>
  );
}