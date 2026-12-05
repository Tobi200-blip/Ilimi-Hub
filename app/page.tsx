import Link from "next/link";

const WHATSAPP_URL = "https://wa.me/2347031141152";

const features = [
  ["Student & staff records", "Keep every important school record organised and easy to access."],
  ["Attendance management", "Record attendance and follow up on absences across classes."],
  ["Results & examinations", "Manage assessment scores, examinations and report-ready results."],
  ["Fees & payments", "Track fee collections, balances and payment activity with clarity."],
  ["Curriculum & lesson planning", "Bring schemes of work, lesson plans and academic delivery together."],
  ["Teacher development", "Support teacher performance, professional development and growth."],
  ["School communication", "Keep school updates and important messages coordinated."],
  ["Reports & analytics", "Turn everyday school information into useful operational insight."],
];

const stats = [
  ["One workspace", "For everyday school operations"],
  ["Whole-school view", "Academic, people and finance workflows"],
  ["Built for Nigeria", "Primary and secondary schools"],
  ["Clearer decisions", "Information organised in one place"],
];

function DemoLink({ children, className }: { children: React.ReactNode; className: string }) {
  return <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
}

function DashboardPreview() {
  return (
    <div className="mx-auto w-full max-w-[800px]">
      <div className="rounded-[16px] border border-[#34465b] bg-[#202b39] p-[10px] shadow-[0_28px_70px_rgba(16,39,68,0.18)]">
        <div className="grid overflow-hidden rounded-[7px] bg-[#f8fafc] md:grid-cols-[174px_1fr]">
          <aside className="hidden min-h-[380px] flex-col gap-[17px] bg-[#102744] px-4 py-[22px] text-white md:flex">
            <strong className="text-base tracking-wide">OMOWEX</strong>
            <strong className="text-[10px] text-[#d7e0ec]">Hillcrest Academy</strong>
            <span className="mt-2 text-[9px] font-bold tracking-widest text-[#9eadc0]">OVERVIEW</span>
            {["Dashboard", "Students", "Attendance", "Results", "Fees", "Staff", "Reports"].map((item, i) => <span key={item} className={`text-[11px] ${i === 0 ? "font-bold text-white" : "text-[#d7e0ec]"}`}>▣ &nbsp;{item}</span>)}
          </aside>
          <div className="min-w-0 p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="font-semibold text-[#102744]">School overview</h3>
              <span className="text-[9px] text-[#66758a]">Illustrative demo data</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[["Total students", "1,248", "+8.2% this term"], ["Present today", "1,186", "95% attendance"], ["Fees collected", "₦8.4m", "+12% this term"]].map(([label, value, note]) => (
                <div key={label} className="rounded-[7px] border border-[#e7eaf0] bg-white p-3">
                  <p className="text-[9px] text-[#66758a]">{label}</p><p className="mt-1 text-xl font-bold text-[#102744]">{value}</p><p className="mt-1 text-[9px] text-[#2f7d62]">{note}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1.6fr_1fr]">
              <div className="rounded-lg border border-[#e7eaf0] bg-white p-3">
                <p className="text-[11px] font-bold text-[#102744]">Attendance overview</p><p className="mt-1 text-[9px] text-[#66758a]">Weekly attendance trend</p>
                <div className="mt-4 flex h-[62px] items-end gap-3">{[32,48,40,57,50,62,44].map((h,i)=><span key={i} className={`w-[22px] rounded-t-[3px] ${i===4?"bg-[#c9a226]":"bg-[#b9c9d8]"}`} style={{height:h}} />)}</div>
              </div>
              <div className="rounded-lg border border-[#e7eaf0] bg-white p-3">
                <p className="text-[11px] font-bold text-[#102744]">Recent activity</p>
                <ul className="mt-3 space-y-2 text-[9px] text-[#66758a]"><li>✓ Attendance submitted</li><li>✓ Results reviewed</li><li>• Fee payment recorded</li><li>• Staff check-in complete</li></ul>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto h-3 w-[34%] rounded-b-xl bg-[#34465b]" />
      <div className="mx-auto h-2 w-[46%] rounded-b-full bg-[#9aa6b2]" />
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen bg-white text-[#172b45]">
      <header className="sticky top-0 z-20 border-b border-[#eee9df] bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[76px] max-w-[1240px] items-center justify-between gap-5 px-5 lg:px-0">
          <Link href="/" className="shrink-0 leading-none">
            <span className="block text-[24px] font-bold tracking-[-1px] text-[#102744]">OMOWEX</span>
            <span className="mt-1 block text-[9px] font-bold tracking-[1.4px] text-[#c9a226]">SCHOOL MANAGEMENT</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium md:flex">
            <a href="#platform" className="hover:text-[#c9a226]">Platform</a><a href="#solutions" className="hover:text-[#c9a226]">Solutions</a><a href="#schools" className="hover:text-[#c9a226]">For schools</a><a href="#footer" className="hover:text-[#c9a226]">Resources</a>
          </nav>
          <div className="flex items-center gap-4">
            <Link href="/login" className="whitespace-nowrap text-[13px] font-bold text-[#102744] hover:text-[#c9a226]">Sign in</Link>
            <DemoLink className="rounded-lg bg-[#102744] px-4 py-3 text-[13px] font-bold text-white transition hover:bg-[#1d3b64]">Request a demo</DemoLink>
          </div>
        </div>
      </header>

      <section className="bg-[#f7f5ef] px-5 pb-16 pt-16 text-center sm:pt-[76px]">
        <div className="mx-auto flex max-w-[1240px] flex-col items-center gap-[17px]">
          <span className="rounded-full bg-[#eee8d8] px-[14px] py-[7px] text-[10px] font-bold tracking-[.5px] text-[#102744]">A CLEARER WAY TO RUN YOUR SCHOOL</span>
          <h1 className="font-[var(--font-playfair)] text-[38px] font-bold leading-[1.12] tracking-[-1.4px] text-[#102744] sm:text-[48px]">Bring your entire school<br className="hidden sm:block" /> into one clear view.</h1>
          <p className="max-w-[920px] text-[15px] leading-7 text-[#66758a] sm:text-base">The school management platform built to help Nigerian primary and secondary schools manage people, learning and everyday operations with confidence.</p>
          <div className="mt-1 flex flex-wrap justify-center gap-3">
            <DemoLink className="rounded-lg bg-[#102744] px-5 py-3 text-[13px] font-bold text-white transition hover:bg-[#1d3b64]">Book a demo</DemoLink>
            <a href="#platform" className="rounded-lg bg-white px-5 py-3 text-[13px] font-bold text-[#102744] transition hover:bg-[#eee8d8]">Explore the platform</a>
          </div>
          <p className="text-[11px] font-medium text-[#66758a]">For primary and secondary schools • Designed for everyday school operations</p>
          <div className="mt-5 w-full"><DashboardPreview /></div>
        </div>
      </section>

      <section id="schools" className="border-b border-[#eee9df] bg-white px-5 py-8">
        <div className="mx-auto grid max-w-[1050px] grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([metric, caption]) => <div key={metric} className="flex min-h-[112px] flex-col items-center justify-center rounded-xl border border-[#e6e1d7] bg-white px-3 py-5 text-center"><p className="text-lg font-bold text-[#102744] sm:text-[21px]">{metric}</p><p className="mt-2 text-[11px] text-[#66758a]">{caption}</p></div>)}
        </div>
      </section>

      <section id="platform" className="px-5 py-16 sm:py-20">
        <div className="mx-auto max-w-[1120px]">
          <div className="mb-9 text-center">
            <p className="text-[10px] font-bold tracking-[1.5px] text-[#a88722]">ONE PLATFORM. BETTER COORDINATION.</p>
            <h2 className="mt-3 font-[var(--font-playfair)] text-3xl font-bold tracking-[-.7px] text-[#102744] sm:text-[38px]">Everything your school needs to stay organised.</h2>
            <p className="mx-auto mt-3 max-w-[730px] text-sm leading-6 text-[#66758a]">Bring academic, administrative and financial workflows together without losing sight of the people behind them.</p>
          </div>
          <div id="solutions" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(([title, description], i) => <article key={title} className="min-h-[176px] rounded-xl border border-[#e6e1d7] bg-white p-[22px] transition hover:-translate-y-1 hover:shadow-lg">
              <div className="mb-3 flex size-[38px] items-center justify-center rounded-[10px] bg-[#f3eddd] text-lg font-bold text-[#a88722]">{["▦","◷","▤","₦","✎","✦","✉","▥"][i]}</div>
              <h3 className="text-[16px] font-bold text-[#102744]">{title}</h3><p className="mt-2 text-[13px] leading-5 text-[#66758a]">{description}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section className="bg-[#102744] px-5 py-12 text-white sm:py-14">
        <div className="mx-auto flex max-w-[1120px] flex-col items-start justify-between gap-7 sm:flex-row sm:items-center">
          <div><p className="text-[10px] font-bold tracking-[1.5px] text-[#d8bd66]">A MORE CONNECTED SCHOOL STARTS HERE.</p><h2 className="mt-3 font-[var(--font-playfair)] text-2xl font-bold sm:text-[32px]">See what OmoweX can do for your school.</h2><p className="mt-3 text-sm text-[#d7e0ec]">Let&apos;s make school operations simpler, clearer and more coordinated.</p></div>
          <DemoLink className="shrink-0 rounded-lg bg-[#c9a226] px-6 py-3 text-[13px] font-bold text-[#102744] transition hover:bg-[#dfc36b]">Request a demo</DemoLink>
        </div>
      </section>

      <footer id="footer" className="border-t border-[#eee9df] bg-white px-5 py-7">
        <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
          <div><p className="text-[20px] font-bold text-[#102744]">OMOWEX</p><p className="text-[9px] font-bold tracking-[1.2px] text-[#c9a226]">SCHOOL MANAGEMENT</p></div>
          <p className="text-xs text-[#66758a]">A clearer view of your school.</p>
          <nav className="flex gap-4 text-xs text-[#66758a]"><a href="#platform">Platform</a><a href="#solutions">Solutions</a><a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Contact</a><a href="#footer">Privacy</a></nav>
        </div>
      </footer>
    </main>
  );
}
