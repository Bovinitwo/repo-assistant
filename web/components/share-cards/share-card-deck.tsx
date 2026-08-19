import type {
  ShareBoundariesCard,
  ShareCardModel,
  ShareCoverCard,
  ShareDeckModel,
  ShareFindingsCard,
  ShareFlowCard,
  ShareKeyIdeaCard,
  ShareProblemCard,
  ShareReadingCard,
  ShareSummaryCard,
  ShareSystemCard,
} from "@/lib/share-deck";
import {
  ShareCardFrame,
  ShareNumberBadge,
  ShareSectionTitle,
} from "./share-card-frame";

function labels(locale: "en" | "zh") {
  return locale === "zh"
    ? {
        series: "每周开源项目拆解",
        coverKicker: "5 分钟读懂",
        problemKicker: "WHY IT EXISTS",
        problemTitle: "它到底解决什么问题？",
        systemKicker: "SYSTEM MAP",
        systemTitle: "先建立系统全景",
        domains: "个服务领域",
        edges: "条关键依赖",
        ideaKicker: "KEY IDEA",
        ideaTitle: "真正的架构中心",
        connections: "条关键连接",
        impact: "拿掉它会怎样",
        entry: "从这里开始读",
        boundaryKicker: "BOUNDARIES",
        boundaryTitle: "边界清楚，代码才好读",
        flowKicker: "GOLDEN FLOW",
        flowTitle: "一条请求如何跑完全程",
        omitted: "个中间步骤已折叠，完整版本见研读附件",
        decision: "关键决策",
        readingKicker: "READ THE CODE",
        readingTitle: "按这个顺序读代码",
        findingsKicker: "SURPRISING FINDINGS",
        findingsTitle: "三个容易忽略的设计",
        summaryKicker: "TAKEAWAYS",
        summaryTitle: "三句话记住这个项目",
      }
    : {
        series: "Weekly open-source teardown",
        coverKicker: "Understand it in 5 minutes",
        problemKicker: "WHY IT EXISTS",
        problemTitle: "What problem does it solve?",
        systemKicker: "SYSTEM MAP",
        systemTitle: "Build the system map first",
        domains: "service domains",
        edges: "key dependencies",
        ideaKicker: "KEY IDEA",
        ideaTitle: "The real architecture center",
        connections: "key connections",
        impact: "What breaks without it",
        entry: "Start reading here",
        boundaryKicker: "BOUNDARIES",
        boundaryTitle: "Clear boundaries make readable code",
        flowKicker: "GOLDEN FLOW",
        flowTitle: "How one request travels end to end",
        omitted: "intermediate steps collapsed; see the research appendix",
        decision: "Key decision",
        readingKicker: "READ THE CODE",
        readingTitle: "Read the code in this order",
        findingsKicker: "SURPRISING FINDINGS",
        findingsTitle: "Three easy-to-miss design choices",
        summaryKicker: "TAKEAWAYS",
        summaryTitle: "Remember the project in three lines",
      };
}

function CoverCard({
  model,
  card,
  page,
}: {
  model: ShareDeckModel;
  card: ShareCoverCard;
  page: number;
}) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame
      repoName={model.repoName}
      page={page}
      accent="indigo"
      eyebrow={l.series}
    >
      <div className="mt-12 inline-flex rounded-full bg-[#e8e7ff] px-7 py-3 text-[30px] font-black text-[#4142b8]">
        {l.coverKicker}
      </div>
      <h1 className="mt-12 max-w-[1020px] break-words text-[116px] font-black leading-[0.95] tracking-[-0.065em] text-[#111827]">
        {model.repoName}
      </h1>
      <p className="mt-14 max-w-[1010px] border-l-[10px] border-[#5b5ce2] pl-10 text-[44px] font-bold leading-[1.5] text-[#344054]">
        {card.pitch}
      </p>
      <div className="mt-24 grid grid-cols-3 gap-5">
        {card.metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-[32px] border-2 border-[#dad6cc] bg-white/70 px-7 py-8"
          >
            <p className="text-[64px] font-black tracking-[-0.04em] text-[#5b5ce2]">
              {metric.value}
            </p>
            <p className="mt-1 text-[28px] font-bold text-[#596579]">
              {metric.label}
            </p>
          </div>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function ProblemCard({
  model,
  card,
  page,
}: {
  model: ShareDeckModel;
  card: ShareProblemCard;
  page: number;
}) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="cyan" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.problemKicker} title={l.problemTitle} />
      <div className="mt-14 rounded-[36px] bg-[#12343b] p-10 text-[39px] font-bold leading-[1.55] text-white">
        {card.lead}
      </div>
      <div className="mt-8 space-y-5">
        {card.points.map((point, index) => (
          <div
            key={point}
            className="flex items-start gap-6 rounded-[28px] border-2 border-[#d8d4ca] bg-white/70 p-7"
          >
            <ShareNumberBadge accent="cyan">{index + 1}</ShareNumberBadge>
            <p className="pt-1 text-[32px] font-semibold leading-[1.5] text-[#344054]">
              {point}
            </p>
          </div>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function SystemCard({
  model,
  card,
  page,
}: {
  model: ShareDeckModel;
  card: ShareSystemCard;
  page: number;
}) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="indigo" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.systemKicker} title={l.systemTitle} />
      <div className="mt-8 flex gap-5 text-[29px] font-bold text-[#596579]">
        <span className="rounded-full bg-white/80 px-6 py-3">{card.domainCount} {l.domains}</span>
        <span className="rounded-full bg-white/80 px-6 py-3">{card.edgeCount} {l.edges}</span>
      </div>
      <div className="mt-10 space-y-5">
        {card.layers.map((layer, layerIndex) => (
          <section
            key={layer.name}
            className="grid grid-cols-[190px_1fr] gap-5 rounded-[30px] border-2 border-[#d7d3ca] bg-white/65 p-6"
          >
            <div className="flex flex-col justify-between rounded-[22px] bg-[#20263a] p-5 text-white">
              <span className="text-[28px] font-bold text-[#aeb7d4]">0{layerIndex + 1}</span>
              <h2 className="text-[31px] font-black leading-tight">{layer.name}</h2>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {layer.domains.map((domain) => (
                <div key={domain.id} className="rounded-[20px] bg-[#eeedff] px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-[28px] font-black leading-tight">{domain.name}</h3>
                    <span className="rounded-full bg-white px-3 py-1 text-[28px] font-bold text-[#5b5ce2]">
                      {domain.connections}
                    </span>
                  </div>
                  <p className="mt-2 text-[28px] font-medium leading-[1.35] text-[#596579]">
                    {domain.purpose}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function KeyIdeaCard({ model, card, page }: { model: ShareDeckModel; card: ShareKeyIdeaCard; page: number }) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="indigo" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.ideaKicker} title={l.ideaTitle} />
      <div className="mt-14 rounded-[44px] bg-[#242654] p-12 text-white">
        <div className="flex items-end justify-between gap-8">
          <div>
            <p className="text-[28px] font-bold text-[#b9baff]">{card.domain.layer}</p>
            <h2 className="mt-3 text-[64px] font-black leading-tight tracking-[-0.04em]">{card.domain.name}</h2>
          </div>
          <div className="text-right">
            <p className="text-[92px] font-black leading-none text-[#8d8fff]">{card.domain.connections}</p>
            <p className="mt-2 text-[28px] font-bold text-[#cfd0ff]">{l.connections}</p>
          </div>
        </div>
        <p className="mt-10 border-t border-white/20 pt-8 text-[35px] font-semibold leading-[1.55] text-[#f2f2ff]">
          {card.domain.purpose}
        </p>
      </div>
      <div className="mt-7 grid gap-5">
        {card.domain.impact && (
          <div className="rounded-[28px] border-2 border-[#ffc48e] bg-[#fff0df] p-7">
            <p className="text-[28px] font-black uppercase tracking-[0.12em] text-[#a34a1f]">{l.impact}</p>
            <p className="mt-3 text-[31px] font-bold leading-[1.45] text-[#713817]">{card.domain.impact}</p>
          </div>
        )}
        {card.domain.entryPoint && (
          <div className="rounded-[28px] border-2 border-[#d7d3ca] bg-white/70 p-7">
            <p className="text-[28px] font-black uppercase tracking-[0.12em] text-[#596579]">{l.entry}</p>
            <code className="mt-3 block break-all text-[30px] font-bold text-[#3435a8]">{card.domain.entryPoint}</code>
          </div>
        )}
      </div>
    </ShareCardFrame>
  );
}

function BoundariesCard({ model, card, page }: { model: ShareDeckModel; card: ShareBoundariesCard; page: number }) {
  const l = labels(model.locale);
  const accents = ["#5b5ce2", "#078b91", "#d86d2b"];
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="cyan" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.boundaryKicker} title={l.boundaryTitle} />
      <div className="mt-14 space-y-7">
        {card.domains.map((domain, index) => (
          <section key={domain.name} className="relative overflow-hidden rounded-[34px] border-2 border-[#d8d4ca] bg-white/75 p-9 pl-12">
            <span className="absolute inset-y-0 left-0 w-3" style={{ backgroundColor: accents[index] }} />
            <div className="flex items-center justify-between gap-6">
              <h2 className="text-[43px] font-black tracking-[-0.03em]">{domain.name}</h2>
              <span className="rounded-full bg-[#f0eee8] px-5 py-2 text-[28px] font-bold text-[#596579]">{domain.layer}</span>
            </div>
            <p className="mt-5 text-[33px] font-semibold leading-[1.5] text-[#475467]">{domain.purpose}</p>
          </section>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function FlowCard({ model, card, page }: { model: ShareDeckModel; card: ShareFlowCard; page: number }) {
  const l = labels(model.locale);
  const kindColor = { input: "#3478f6", process: "#5b5ce2", storage: "#078b91", output: "#d86d2b" };
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="cyan" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.flowKicker} title={l.flowTitle} description={`${card.name} · ${card.purpose}`} />
      <div className="mt-8 grid grid-cols-2 gap-x-7 gap-y-4">
        {card.steps.map((step, index) => (
          <div key={step.id} className="relative flex min-h-[145px] gap-5 rounded-[26px] border-2 border-[#d7d3ca] bg-white/75 p-6">
            <span className="flex h-12 min-w-12 items-center justify-center rounded-full text-[28px] font-black text-white" style={{ backgroundColor: kindColor[step.kind] }}>
              {index + 1}
            </span>
            <div>
              <h3 className="text-[29px] font-black leading-tight">{step.label}</h3>
              {step.detail && <p className="mt-2 text-[28px] font-medium leading-[1.35] text-[#596579]">{step.detail}</p>}
              {step.decision && <p className="mt-2 text-[28px] font-bold leading-[1.3] text-[#9a451d]">{l.decision} · {step.decision}</p>}
            </div>
          </div>
        ))}
        {card.omittedCount > 0 && (
          <div className="flex min-h-[145px] items-center rounded-[26px] border-2 border-dashed border-[#8f90e8] bg-[#eeedff] p-6 text-[28px] font-bold leading-[1.4] text-[#4142a8]">
            +{card.omittedCount} {l.omitted}
          </div>
        )}
      </div>
    </ShareCardFrame>
  );
}

function ReadingCard({ model, card, page }: { model: ShareDeckModel; card: ShareReadingCard; page: number }) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="indigo" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.readingKicker} title={l.readingTitle} />
      <div className="mt-16 space-y-8">
        {card.stops.map((stop, index) => (
          <section key={`${stop.path}-${index}`} className="grid grid-cols-[100px_1fr] gap-8 rounded-[34px] border-2 border-[#d7d3ca] bg-white/75 p-9">
            <span className="text-[76px] font-black leading-none text-[#5b5ce2]">0{index + 1}</span>
            <div>
              <h2 className="text-[42px] font-black">{stop.label}</h2>
              <code className="mt-3 block break-all text-[28px] font-bold leading-[1.4] text-[#3435a8]">{stop.path}</code>
              <p className="mt-4 text-[30px] font-semibold leading-[1.45] text-[#596579]">{stop.purpose}</p>
            </div>
          </section>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function FindingsCard({ model, card, page }: { model: ShareDeckModel; card: ShareFindingsCard; page: number }) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="amber" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.findingsKicker} title={l.findingsTitle} />
      <div className="mt-16 space-y-7">
        {card.items.map((item, index) => (
          <section key={item} className="flex items-start gap-8 rounded-[36px] border-2 border-[#f4c99d] bg-[#fff4e8] p-9">
            <ShareNumberBadge accent="amber">{index + 1}</ShareNumberBadge>
            <p className="pt-1 text-[36px] font-bold leading-[1.5] text-[#67381f]">{item}</p>
          </section>
        ))}
      </div>
    </ShareCardFrame>
  );
}

function SummaryCard({ model, card, page }: { model: ShareDeckModel; card: ShareSummaryCard; page: number }) {
  const l = labels(model.locale);
  return (
    <ShareCardFrame repoName={model.repoName} page={page} accent="indigo" eyebrow={l.series}>
      <ShareSectionTitle kicker={l.summaryKicker} title={l.summaryTitle} />
      <div className="mt-16 space-y-7">
        {card.takeaways.map((takeaway, index) => (
          <section key={takeaway} className="grid grid-cols-[76px_1fr] gap-7 rounded-[32px] border-2 border-[#d7d3ca] bg-white/75 p-8">
            <span className="text-[58px] font-black leading-none text-[#5b5ce2]">{index + 1}</span>
            <p className="text-[35px] font-bold leading-[1.5] text-[#344054]">{takeaway}</p>
          </section>
        ))}
      </div>
      <div className="mt-12 rounded-[36px] bg-[#242654] px-10 py-9 text-center text-[39px] font-black text-white">
        {card.cta}
      </div>
    </ShareCardFrame>
  );
}

export function ShareCard({ model, card, page }: { model: ShareDeckModel; card: ShareCardModel; page: number }) {
  switch (card.key) {
    case "cover":
      return <CoverCard model={model} card={card} page={page} />;
    case "problem":
      return <ProblemCard model={model} card={card} page={page} />;
    case "system":
      return <SystemCard model={model} card={card} page={page} />;
    case "key-idea":
      return <KeyIdeaCard model={model} card={card} page={page} />;
    case "boundaries":
      return <BoundariesCard model={model} card={card} page={page} />;
    case "flow":
      return <FlowCard model={model} card={card} page={page} />;
    case "reading":
      return <ReadingCard model={model} card={card} page={page} />;
    case "findings":
      return <FindingsCard model={model} card={card} page={page} />;
    case "summary":
      return <SummaryCard model={model} card={card} page={page} />;
  }
}
