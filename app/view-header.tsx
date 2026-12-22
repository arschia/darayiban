import type { ReactNode } from "react";

export function ViewHeader({ kicker, title, text, action }: { kicker: string; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="view-header">
      <div><span>{kicker}</span><h1>{title}</h1><p>{text}</p></div>
      {action}
    </div>
  );
}
