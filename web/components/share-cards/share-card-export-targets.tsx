"use client";

import type { ShareCardKey, ShareDeckModel } from "@/lib/share-deck";
import { ShareCard } from "./share-card-deck";

export function ShareCardExportTargets({
  model,
  register,
}: {
  model: ShareDeckModel;
  register: (key: ShareCardKey, node: HTMLElement | null) => void;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[-1]"
      style={{ transform: "translateX(-200vw)" }}
    >
      {model.cards.map((card, index) => (
        <div key={card.key} ref={(node) => register(card.key, node)}>
          <ShareCard model={model} card={card} page={index + 1} />
        </div>
      ))}
    </div>
  );
}
