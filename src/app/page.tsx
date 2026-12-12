import Image from 'next/image';
import Logo from './components/logo';
import Link from 'next/link';
import FloatingIconsBackground from './components/floating-icon-background';
import TrafficCop from './components/traffic-cop';
import WaitlistForm from './components/waitlist-form';
import MascotLanding from './components/mascot-landing';
import { LandingLivePreview } from './components/landing-live-preview';

export const metadata = {
    title: 'CashCat - MCP-First Zero-Based Budgeting for Humans & AI Agents',
    description:
        'Banks locked down Open Banking, so we built a free read & write MCP server instead. Snap receipts in Claude or ChatGPT, import bank statements, and master zero-based budgeting with total control over your data.',
    keywords: [
        'MCP budgeting app',
        'AI agent personal finance',
        'zero-based budgeting',
        'Model Context Protocol finance',
        'Claude MCP budget',
        'free budget tracker',
        'open source budgeting',
        'receipt scanner MCP',
    ],
    authors: [{ name: 'Indigo Nolan' }, { name: 'Josh Wilcox' }],
    openGraph: {
        title: 'CashCat - Zero-Based Budgeting for Humans & Their AI Agents',
        description:
            'Your money. Your rules. The free, open-source zero-based budgeting app with a full read & write MCP server and OAuth 2.1.',
        url: 'https://cashcat.app',
        siteName: 'CashCat',
        locale: 'en_GB',
        type: 'website',
        images: [
            {
                url: 'https://cashcat.app/media/og.png',
                width: 1464,
                height: 828,
                alt: 'CashCat Dashboard',
            },
        ],
    },
    twitter: {
        card: 'summary_large_image',
        title: 'CashCat - Zero-Based Budgeting for Humans & Their AI Agents',
        description:
            'Banks killed Open Banking for indies, so we made CashCat MCP-first. Connect Claude, ChatGPT, Cursor, or any MCP agent for free.',
        images: ['https://cashcat.app/media/og.png'],
    },
};

export default function Landing() {
    return (
        <div className="relative min-h-screen font-[family-name:var(--font-suse)] selection:bg-green selection:text-black">
            <TrafficCop />
            <FloatingIconsBackground />
            <MascotLanding />

            {/* Navbar */}
            <nav className="fixed top-0 left-0 right-0 z-50 bg-[#0a0a0a]/85 backdrop-blur-xl border-b border-white/10">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                    <Link href="/" className="flex items-center gap-2.5 shrink-0">
                        <Image
                            src="/logo.png"
                            alt="CashCat Logo"
                            width={36}
                            height={36}
                            className="rounded-xl w-8 h-8 sm:w-9 sm:h-9"
                        />
                        <span className="text-xl sm:text-2xl font-black tracking-tight text-green">
                            Cash<span className="text-white">Cat</span>
                        </span>
                    </Link>
                    <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                        <Link
                            href="/docs/mcp"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="mcp_docs"
                            data-umami-event-location="navbar"
                            className="text-green hover:text-white font-semibold transition-colors hidden md:block text-sm"
                        >
                            MCP Docs
                        </Link>
                        <Link
                            href="/learn"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="demo"
                            data-umami-event-location="navbar"
                            className="text-white/70 hover:text-white font-medium transition-colors hidden md:block text-sm"
                        >
                            Demo
                        </Link>
                        <Link
                            href="#pricing"
                            className="text-white/70 hover:text-white font-medium transition-colors hidden md:block text-sm"
                        >
                            Pricing
                        </Link>
                        <Link
                            href="https://github.com/Lem0naise/cashcat"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-white/60 hover:text-white transition-colors hidden sm:block"
                            aria-label="GitHub Repository"
                        >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                            </svg>
                        </Link>
                        <Link
                            href="/login"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="login"
                            data-umami-event-location="navbar"
                            className="text-white/80 hover:text-white font-medium transition-colors hidden sm:block text-sm"
                        >
                            Log In
                        </Link>
                        <Link
                            href="/signup"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="signup"
                            data-umami-event-location="navbar"
                            className="bg-green text-black px-3.5 py-2 sm:px-4 rounded-lg font-bold hover:bg-green-dark transition-all text-xs sm:text-sm whitespace-nowrap shrink-0"
                        >
                            Get Started Free
                        </Link>
                    </div>
                </div>
            </nav>

            <main className="container mx-auto px-4 sm:px-6 pt-28 sm:pt-36 pb-16 sm:pb-20">
                {/* Hero Section */}
                <div className="flex flex-col items-center justify-center text-center max-w-4xl mx-auto mb-16 md:mb-24">
                    <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black mb-6 leading-[1.08] tracking-tight">
                        Zero-Based Budgeting <br className="hidden sm:block" />
                        <span className="text-gradient">for You &amp; Your AI</span>
                    </h1>

                    <p className="text-base sm:text-xl md:text-2xl text-white/75 max-w-2xl mx-auto mb-8 sm:mb-10 leading-relaxed">
                        The zero-based budgeting app that gives you and your agents total control. Banks locked down Open Banking, so we built a{' '}
                        <span className="text-green font-bold">free webapp with an MCP server</span> instead.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 w-full sm:w-auto max-w-sm sm:max-w-none">
                        <Link
                            href="/signup"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="signup"
                            data-umami-event-location="hero"
                            className="px-7 py-3.5 sm:px-8 sm:py-4 bg-green text-black font-bold rounded-xl hover:bg-green-dark transition-all text-base sm:text-lg shadow-[0_0_20px_rgba(132,214,132,0.3)] hover:shadow-[0_0_30px_rgba(132,214,132,0.5)] transform hover:-translate-y-0.5"
                        >
                            Start Budgeting Free
                        </Link>
                        <Link
                            href="/learn"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="demo"
                            data-umami-event-location="hero"
                            className="px-7 py-3.5 sm:px-8 sm:py-4 bg-white/5 text-white font-bold rounded-xl hover:bg-white/10 transition-all text-base sm:text-lg border border-white/15 backdrop-blur-sm whitespace-nowrap"
                        >
                            Try Interactive Demo
                        </Link>
                        <Link
                            href="/docs/mcp"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="mcp_docs"
                            data-umami-event-location="hero"
                            className="px-6 py-3.5 sm:py-4 bg-transparent text-green font-bold rounded-xl hover:bg-green/10 transition-all text-base sm:text-lg border border-green/30 whitespace-nowrap"
                        >
                            MCP Docs &rarr;
                        </Link>
                    </div>

                    {/* Works With Strip */}
                    <div className="mt-10 sm:mt-12 pt-7 sm:pt-8 border-t border-white/10 w-full max-w-3xl">
                        <p className="text-[11px] sm:text-xs uppercase tracking-widest text-white/40 font-bold mb-4">
                            Works out of the box with
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-white/75">
                            {['Claude Mobile & Web', 'ChatGPT', 'Claude Code', 'Cursor', 'OpenCode', 'T3 Code', 'Any MCP Client'].map((client) => (
                                <span
                                    key={client}
                                    className="px-3 py-1.5 rounded-full bg-white/[.04] border border-white/10"
                                >
                                    {client}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Live Interactive UI Preview */}
                <LandingLivePreview />

                {/* Flagship MCP Workflow Showcase */}
                <div className="max-w-7xl mx-auto mb-16 sm:mb-20">
                    <div className="glass-card-blue p-5 sm:p-8 md:p-12 border border-green/25 rounded-3xl relative overflow-hidden">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10 items-center">
                            <div className="space-y-4 sm:space-y-5">
                                <span className="inline-block px-3 py-1 bg-green/20 text-green rounded-full text-xs font-black uppercase tracking-wider border border-green/30">
                                    No Open Banking? No Problem.
                                </span>
                                <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-white leading-tight">
                                    Snap a receipt. Drop a PDF. <br />
                                    <span className="text-green">Your agent handles the rest.</span>
                                </h2>
                                <p className="text-white/75 text-sm sm:text-base md:text-lg leading-relaxed">
                                    Instead of bolting a gimmicky chatbot onto a website or forcing you to hand over bank passwords,
                                    CashCat exposes <strong className="text-white">every action in the UI</strong> through a standard Streamable HTTP MCP server at{' '}
                                    <code className="text-green bg-black/40 px-2 py-0.5 rounded text-xs sm:text-sm break-all">cashcat.app/api/mcp</code>.
                                </p>
                                <ul className="space-y-2.5 text-sm md:text-base text-white/80">
                                    <li className="flex items-start gap-3">
                                        <span className="text-green font-bold mt-0.5">✓</span>
                                        <span><strong>1-Click OAuth 2.1</strong> in Claude Mobile &amp; ChatGPT with zero config files</span>
                                    </li>
                                    <li className="flex items-start gap-3">
                                        <span className="text-green font-bold mt-0.5">✓</span>
                                        <span><strong>Full support for all functions</strong>: split receipts, recurring bills, bulk statements, budgets, transfers &amp; reconciliation</span>
                                    </li>
                                    <li className="flex items-start gap-3">
                                        <span className="text-green font-bold mt-0.5">✓</span>
                                        <span><strong>Apple Pay &amp; Android auto-log</strong>: instant real-time spend tracking via iOS Shortcuts &amp; Monzo/Starling MacroDroid</span>
                                    </li>
                                </ul>
                            </div>

                            {/* Simulated clean MCP trace card */}
                            <div className="bg-black/50 border border-white/15 rounded-2xl p-4 sm:p-5 text-xs sm:text-sm space-y-3 shadow-2xl">
                                <div className="p-3.5 rounded-xl bg-white/[.04] border border-white/10 text-white/90 leading-relaxed">
                                    <span className="text-white/40 block text-[11px] font-semibold tracking-wider mb-1">YOU + PHOTO</span>
                                    &ldquo;Log this Sainsbury&apos;s receipt (£34.80) and check how much Groceries budget I have left.&rdquo;
                                </div>
                                <div className="p-3.5 rounded-xl bg-green/[.07] border border-green/25 text-green space-y-2">
                                    <div className="text-white/50 text-[11px] font-semibold tracking-wider">MCP TOOL CALLS</div>
                                    <div className="space-y-1.5 font-mono text-xs break-words leading-relaxed">
                                        <div className="pl-2.5 border-l-2 border-green/40">
                                            cashcat_suggest_category(&quot;Sainsbury&apos;s&quot;)
                                            <span className="text-white/60 block sm:inline sm:ml-2">Groceries (high)</span>
                                        </div>
                                        <div className="pl-2.5 border-l-2 border-green/40">
                                            cashcat_create_transaction(£34.80, &quot;Groceries&quot;, duplicate: none)
                                        </div>
                                        <div className="pl-2.5 border-l-2 border-green/40">
                                            cashcat_get(&quot;categories/budget-left&quot;)
                                        </div>
                                    </div>
                                </div>
                                <div className="p-3.5 rounded-xl bg-white/[.04] border border-white/10 text-white/85 leading-relaxed">
                                    <span className="text-white/40 block text-[11px] font-semibold tracking-wider mb-1">YOUR AGENT</span>
                                    Logged <strong className="text-white">£34.80 at Sainsbury&apos;s</strong> under{' '}
                                    <strong className="text-green">Groceries</strong> (flagged for review). You have{' '}
                                    <strong className="text-green">£142.20 left</strong> in Groceries this month.
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Features Bento Grid */}
                <div id="features" className="max-w-7xl mx-auto mb-16 sm:mb-24">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                        {/* Main Feature - Large */}
                        <div className="md:col-span-2 glass-card-blue p-5 sm:p-7 glass-card-hover relative overflow-hidden group">
                            <div className="relative z-10">
                                <div className="w-11 h-11 bg-green/10 rounded-xl flex items-center justify-center mb-4 text-green border border-green/20">
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-green">
                                        <path d="M12 2L2 7V10C2 16 6 20.9 12 22C18 20.9 22 16 22 10V7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                                        <path d="M9 12L11 14L15 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                </div>
                                <h3 className="text-xl sm:text-2xl font-bold text-white mb-2">Zero-Based Budgeting</h3>
                                <p className="text-white/70 text-sm sm:text-base leading-relaxed max-w-lg">
                                    Give every penny a job. Unspent money rolls forward automatically, and editing past transactions cascades cleanly across your entire budget.
                                </p>
                            </div>
                            <div className="absolute right-0 bottom-0 opacity-10 transform translate-x-10 translate-y-10 group-hover:translate-x-6 group-hover:translate-y-6 transition-transform duration-500">
                                <svg width="220" height="220" viewBox="0 0 24 24" fill="currentColor" className="text-green">
                                    <path d="M12 2L2 7V10C2 16 6 20.9 12 22C18 20.9 22 16 22 10V7L12 2Z" />
                                </svg>
                            </div>
                        </div>

                        {/* Secondary Feature - Vertical */}
                        <div className="glass-card-blue p-5 sm:p-7 glass-card-hover flex flex-col justify-between group">
                            <div>
                                <div className="w-10 h-10 bg-blue/10 rounded-xl flex items-center justify-center mb-4 text-blue border border-blue/20">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="text-blue">
                                        <path d="M3 7V17C3 18.1 3.9 19 5 19H19C20.1 19 21 18.1 21 17V7C21 5.9 20.1 5 19 5H5C3.9 5 3 5.9 3 7Z" stroke="currentColor" strokeWidth="2" />
                                        <path d="M16 3V7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                        <path d="M8 3V7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                    </svg>
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Multi-Account &amp; Transfers</h3>
                                <p className="text-white/70 text-sm sm:text-base">
                                    Track current accounts, savings, credit cards, and cash in one view. Reconcile balances manually or via your AI agent in seconds.
                                </p>
                            </div>
                        </div>

                        {/* Third Feature */}
                        <div className="glass-card-blue p-5 sm:p-7 glass-card-hover group">
                            <div className="w-10 h-10 bg-reddy/10 rounded-xl flex items-center justify-center mb-4 text-reddy border border-reddy/20">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="text-reddy">
                                    <path d="M22 12H18L15 21L9 3L6 12H2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Future Ready</h3>
                            <p className="text-white/70 text-sm sm:text-base">
                                Budget for future months today. Plan ahead for irregular bills, sinking funds, and savings goals with automatic rollover math.
                            </p>
                        </div>

                        {/* Feature 4 - Compact Wide */}
                        <div className="md:col-span-2 glass-card-blue p-5 sm:p-7 glass-card-hover flex flex-col md:flex-row items-center gap-6">
                            <div className="flex-1">
                                <span className="inline-block px-2.5 py-0.5 bg-green/20 text-green rounded-full text-[11px] font-bold uppercase tracking-wider mb-3 border border-green/20">For Data Nerds</span>
                                <h3 className="text-xl sm:text-2xl font-bold text-white mb-2">Ultimate Control Over Your Data</h3>
                                <p className="text-white/70 text-sm sm:text-base mb-4 leading-relaxed">
                                    AGPL-3.0 open source, with a clean REST API, Streamable HTTP MCP server, smart CSV importer, and raw JSON export anytime. No lock-in, no ads, no selling your data.
                                </p>
                                <ul className="space-y-2 text-sm">
                                    <li className="flex items-center gap-2.5 text-white/80">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="text-green shrink-0">
                                            <path d="M20 6L9 17L4 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                        Full Read &amp; Write MCP Server + REST API
                                    </li>
                                    <li className="flex items-center gap-2.5 text-white/80">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="text-green shrink-0">
                                            <path d="M20 6L9 17L4 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                        Net Worth, Spending Breakdown &amp; Sankey Money Flow
                                    </li>
                                    <li className="flex items-center gap-2.5 text-white font-medium">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="text-green shrink-0">
                                            <path d="M20 6L9 17L4 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                        Raw JSON &amp; CSV Export anytime
                                    </li>
                                </ul>
                            </div>
                            <div className="hidden md:flex w-36 h-36 shrink-0 bg-gradient-to-br from-green/20 to-blue/20 rounded-2xl items-center justify-center p-6 border border-white/5">
                                <svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor" className="text-white/80">
                                    <path d="M6,16.5L3,19.44V11H6M11,14.66L9.43,13.32L8,14.64V7H11M16,13L13,16V3H16M18.81,12.81L17,11H22V16L20.21,14.21L13,21.36L9.53,18.34L5.75,22H3L9.47,15.66L13,18.64" />
                                </svg>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Mobile App Section */}
                <div id="waitlist" className="py-24 max-w-6xl mx-auto border-t border-white/10">
                    <div className="flex flex-col md:flex-row items-center gap-16">
                        <div className="hidden md:block w-full md:w-1/2 relative">
                            <div className="relative mx-auto border-gray-800 bg-gray-900 border-[8px] rounded-[2.5rem] h-[500px] w-[280px] shadow-xl flex flex-col justify-center items-center overflow-hidden">
                                <div className="h-[32px] w-[3px] bg-gray-800 absolute -start-[17px] top-[72px] rounded-s-lg"></div>
                                <div className="h-[46px] w-[3px] bg-gray-800 absolute -start-[17px] top-[124px] rounded-s-lg"></div>
                                <div className="h-[46px] w-[3px] bg-gray-800 absolute -start-[17px] top-[178px] rounded-s-lg"></div>
                                <div className="h-[64px] w-[3px] bg-gray-800 absolute -end-[17px] top-[142px] rounded-e-lg"></div>
                                <div className="rounded-[2rem] overflow-hidden w-[260px] h-[480px] bg-[#0a0a0a] relative">
                                    <div className="absolute top-0 left-0 right-0 h-14 bg-black/50 z-20 backdrop-blur-md flex items-end justify-center pb-2">
                                        <div className="w-20 h-6 bg-black rounded-full"></div>
                                    </div>
                                    <div className="p-3.5 pt-16 space-y-3 text-left">
                                        <div className="rounded-xl bg-green/15 border border-green/30 p-3">
                                            <div className="text-[10px] text-white/55 uppercase tracking-wider">Monzo Current</div>
                                            <div className="text-2xl font-black text-green tabular-nums">£1,248.40</div>
                                            <div className="text-[10px] text-white/60 mt-0.5">Apple Pay Auto-Log · Active</div>
                                        </div>
                                        <div className="p-2.5 rounded-xl bg-white/[.05] border border-white/10 space-y-1.5">
                                            <div className="flex justify-between text-xs">
                                                <span className="font-bold text-white">Groceries</span>
                                                <span className="text-green font-bold tabular-nums">£139.60 left</span>
                                            </div>
                                            <div className="w-full h-1.5 rounded-full bg-white/10">
                                                <div className="w-[45%] h-full rounded-full bg-green" />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5 text-xs">
                                            <div className="p-2.5 rounded-xl bg-white/[.04] border border-white/10 flex justify-between items-center">
                                                <div>
                                                    <div className="font-semibold text-white">Pret A Manger <span className="text-[9px] px-1 rounded bg-blue/20 text-blue ml-1">Auto</span></div>
                                                    <div className="text-[10px] text-white/45">Dining Out · Just now</div>
                                                </div>
                                                <span className="text-reddy font-bold tabular-nums">-£5.40</span>
                                            </div>
                                            <div className="p-2.5 rounded-xl bg-white/[.04] border border-white/10 flex justify-between items-center">
                                                <div>
                                                    <div className="font-semibold text-white">Tesco <span className="text-[9px] px-1 rounded bg-green/20 text-green ml-1">MCP</span><span className="text-[9px] px-1 rounded bg-purple-500/20 text-purple-300 ml-1">Split</span></div>
                                                    <div className="text-[10px] text-white/45">Groceries + Household</div>
                                                </div>
                                                <span className="text-reddy font-bold tabular-nums">-£48.00</span>
                                            </div>
                                            <div className="p-2.5 rounded-xl bg-white/[.04] border border-white/10 flex justify-between items-center">
                                                <div>
                                                    <div className="font-semibold text-white">Spotify <span className="text-[9px] px-1 rounded bg-white/10 text-white/60 ml-1">Recurring</span></div>
                                                    <div className="text-[10px] text-white/45">Subscriptions · 14 Dec</div>
                                                </div>
                                                <span className="text-reddy font-bold tabular-nums">-£10.99</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-green/20 to-transparent flex items-end justify-center pb-6"></div>
                                </div>
                            </div>
                            <div className="absolute -z-10 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] h-[350px] bg-green/20 rounded-full blur-3xl opacity-30"></div>
                        </div>

                        <div className="w-full md:w-1/2 text-center md:text-left">
                            <span className="inline-block px-3 py-1 bg-green/15 text-green border border-green/30 rounded-full text-xs font-bold uppercase tracking-wider mb-4">
                                Web · PWA · Mobile Beta
                            </span>
                            <h2 className="text-4xl font-bold mb-6 text-white">Budget on Any Device.</h2>
                            <p className="text-lg text-white/70 mb-8 leading-relaxed">
                                Use CashCat on any browser today, install it as a PWA, connect Claude Mobile for photo receipt capture, or join our native Android &amp; iOS testing tracks.
                            </p>

                            <div className="pt-4 border-t border-white/10">
                                <p className="text-base text-white/70 mb-6 leading-relaxed">
                                    Want early access to our <span className="text-green font-semibold">native Android &amp; iOS apps</span>? Join the waitlist below.
                                </p>
                                <WaitlistForm />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Social Proof */}
                <div className="text-center py-20 border-t border-white/10">
                    <h2 className="text-3xl font-bold mb-8 text-white">Join the Community</h2>
                    <p className="text-white/70 max-w-2xl mx-auto mb-10 text-lg">
                        We&apos;re building CashCat in the open. Join our Discord to share MCP workflows, request tools, or chat with the team.
                    </p>
                    <Link
                        href="https://discord.gg/C9mYnEdAQA"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-umami-event="cta_clicked"
                        data-umami-event-target="discord"
                        data-umami-event-location="community"
                        className="sm:mr-4 mt-2 inline-flex items-center gap-3 px-8 py-4 bg-[#5865F2] text-white font-bold rounded-xl hover:bg-[#4752C4] transition-all text-lg"
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z" />
                        </svg>
                        Join Our Discord
                    </Link>
                    <Link
                        href="https://github.com/Lem0naise/cashcat"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-umami-event="cta_clicked"
                        data-umami-event-target="github"
                        data-umami-event-location="community"
                        className="sm:ml-4 mt-2 inline-flex items-center gap-3 px-8 py-4 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 border border-white/10 transition-all text-lg"
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                        </svg>
                        Star on GitHub
                    </Link>
                </div>

                {/* Pricing Section */}
                <div id="pricing" className="text-center mb-8 sm:mb-12 border-t border-white/10 pt-10 sm:pt-14">
                    <h2 className="text-3xl sm:text-5xl font-black mb-3 sm:mb-4">
                        Simple, fair <span className="text-gradient">pricing</span>
                    </h2>
                    <p className="text-sm sm:text-lg text-white/70 max-w-xl mx-auto">
                        Full zero-based budgeting and our read/write MCP server are free forever. Upgrade to CashTiger for deep visual analytics and to support indie development.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-7 mb-10 sm:mb-16 max-w-4xl mx-auto">
                    {/* Free Tier */}
                    <div className="glass-card-blue p-5 sm:p-7 flex flex-col h-full border border-white/10 relative overflow-hidden group">
                        <div className="mb-5 sm:mb-6">
                            <h3 className="text-2xl sm:text-3xl font-bold text-white mb-1">Free</h3>
                            <p className="text-white/60 text-sm mb-4">Everything you need, including Bring Your Own AI.</p>
                            <div className="text-3xl sm:text-5xl font-black text-white">
                                £0<span className="text-base sm:text-xl text-white/50 font-normal">/forever</span>
                            </div>
                        </div>

                        <ul className="space-y-2.5 sm:space-y-3.5 mb-6 flex-grow text-sm sm:text-base">
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/90">
                                    <strong className="text-green">Full Read &amp; Write MCP Server</strong> (OAuth 2.1 + API keys)
                                </span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/90">
                                    <strong className="text-green">Unlimited CSV &amp; JSON Imports and Exports</strong> (never paywalled)
                                </span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80">Recurring bills, split receipts &amp; Apple Pay / Android shortcuts</span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80">Full zero-based budgeting with rollovers &amp; future months</span>
                            </li>
                        </ul>

                        <Link
                            href="/signup"
                            data-umami-event="cta_clicked"
                            data-umami-event-target="signup_free"
                            data-umami-event-location="pricing"
                            className="w-full py-3 sm:py-3.5 rounded-xl font-bold bg-white/5 text-white hover:bg-white/10 transition-colors text-center border border-white/10 text-sm sm:text-base"
                        >
                            Get Started Free
                        </Link>
                    </div>

                    {/* Pro Tier */}
                    <div className="glass-card-blue p-5 pt-8 sm:p-7 flex flex-col h-full border border-green/30 relative overflow-hidden group shadow-[0_0_30px_rgba(132,214,132,0.15)]">
                        <div className="absolute top-0 right-0 bg-green text-black text-[10px] sm:text-xs font-bold px-2.5 py-1 rounded-bl-lg">
                            POWER USERS &amp; SUPPORTERS
                        </div>

                        <div className="mb-5 sm:mb-6">
                            <h3 className="text-2xl sm:text-3xl font-bold text-gradient mb-1">CashTiger</h3>
                            <p className="text-white/60 text-sm mb-4">Deep visual analytics and unlimited accounts.</p>
                            <div className="flex items-end gap-1.5 text-white mb-1.5">
                                <span className="text-3xl sm:text-5xl font-black">£2.99</span>
                                <span className="text-base sm:text-xl text-white/50 mb-0.5 sm:mb-1">/mo</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="text-white/55 text-xs sm:text-sm font-medium">
                                    or £29.99/year <span className="text-white/90">(£2.50/mo)</span>
                                </div>
                                <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-black bg-green text-black uppercase tracking-wider">
                                    Save £5.89
                                </span>
                            </div>
                        </div>

                        <ul className="space-y-2.5 sm:space-y-3.5 mb-6 flex-grow text-sm sm:text-base">
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80"><strong className="text-white">Unlimited</strong> Bank, Savings &amp; Credit Accounts</span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80"><strong className="text-white">Money Flow Diagram:</strong> Interactive Sankey chart of all transactions</span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80"><strong className="text-white">Custom Date Ranges &amp; Full History</strong></span>
                            </li>
                            <li className="flex items-start gap-2.5">
                                <svg className="w-4 h-4 sm:w-5 sm:h-5 text-green flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-white/80">Directly supports independent, open-source development</span>
                            </li>
                        </ul>

                        <div className="space-y-2">
                            <Link
                                href="/signup"
                                data-umami-event="cta_clicked"
                                data-umami-event-target="signup_pro"
                                data-umami-event-location="pricing"
                                className="block w-full py-3 sm:py-3.5 rounded-xl font-bold bg-green text-black hover:bg-green-dark transition-colors text-center shadow-[0_0_20px_rgba(132,214,132,0.3)] text-sm sm:text-base"
                            >
                                Get Started
                            </Link>
                            <p className="text-white/40 text-xs sm:text-sm text-center">
                                Upgrade to CashTiger anytime from within the app
                            </p>
                        </div>
                    </div>
                </div>
            </main>

            {/* Footer */}
            <footer className="border-t border-white/10 bg-black/20 backdrop-blur-sm py-12">
                <div className="container mx-auto px-6 text-center">
                    <div className="mb-8">
                        <Logo />
                    </div>
                    <div className="flex flex-wrap justify-center gap-8 mb-8 text-sm font-medium text-white/60">
                        <Link href="https://github.com/Lem0naise/cashcat" target="_blank" rel="noopener noreferrer" className="hover:text-green transition-colors">GitHub (AGPL-3.0 Open Source)</Link>
                        <Link href="/docs/mcp" className="hover:text-green transition-colors">Connect AI (MCP)</Link>
                        <Link href="/about" className="hover:text-green transition-colors">About Us</Link>
                        <Link href="/learn" className="hover:text-green transition-colors">How it Works</Link>
                        <Link href="/updates" className="hover:text-green transition-colors">Changelog</Link>
                        <Link href="/docs" className="hover:text-green transition-colors">Documentation</Link>
                        <Link href="/terms" className="hover:text-green transition-colors">Terms &amp; Privacy</Link>
                    </div>
                    <p className="text-white/30 text-xs">
                        &copy; {new Date().getFullYear()} CashCat. Built with ❤️ for financial freedom.
                    </p>
                </div>
            </footer>
        </div>
    );
}
