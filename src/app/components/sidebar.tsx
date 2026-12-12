'use client';

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export default function Sidebar() {
    const router = useRouter();
    const pathname = usePathname();

    const isActive = (path: string) => pathname === path;

    return (
        <aside className="fixed left-0 top-16 bottom-0 min-w-20 w-20 lg:w-1/7 bg-background/95 backdrop-blur-sm border-r border-white/[.15] p-4 hidden md:block font-[family-name:var(--font-suse)] fade-in">
            <div className="flex flex-col gap-4">
                <div className="text-sm font-semibold mb-4 text-white/60 uppercase tracking-wider">Menu</div>

                <Link
                    className={`flex items-center gap-3 p-2 rounded-lg transition-all duration-200 group ${isActive('/budget')
                        ? 'bg-green/10 text-green'
                        : 'hover:bg-white/[.05]'
                        }`}
                    href="/budget"
                >
                    <Image
                        aria-hidden
                        src="/money.svg"
                        alt="Money icon"
                        width={16}
                        height={16}
                        className={` image-black transition-opacity ${isActive('/budget')
                            ? 'opacity-100'
                            : 'opacity-70 group-hover:opacity-100'
                            }`}
                    />
                    <span className="text-sm hidden lg:inline">Budget</span>
                </Link>
                <Link
                    id="tour-sidebar-stats"
                    className={`flex items-center gap-3 p-2 rounded-lg transition-all duration-200 group ${isActive('/stats')
                        ? 'bg-green/10 text-green'
                        : 'hover:bg-white/[.05]'
                        }`}
                    href="/stats"
                >
                    <Image
                        aria-hidden
                        src="/stats.svg"
                        alt="Home icon"
                        width={16}
                        height={16}
                        className={`image-black transition-opacity ${isActive('/stats')
                            ? 'opacity-100'
                            : 'opacity-70 group-hover:opacity-100'
                            }`}
                    />
                    <span className="text-sm hidden lg:inline">Stats</span>
                </Link>
                <Link
                    id="tour-sidebar-transactions"
                    className={`flex items-center gap-3 p-2 rounded-lg transition-all duration-200 group ${isActive('/budget/transactions')
                        ? 'bg-green/10 text-green'
                        : 'hover:bg-white/[.05]'
                        }`}
                    href="/budget/transactions"
                >
                    <Image
                        aria-hidden
                        src="/transactions.svg"
                        alt="Transactions icon"
                        width={16}
                        height={16}
                        className={`image-black transition-opacity ${isActive('/budget/transactions')
                            ? 'opacity-100'
                            : 'opacity-70 group-hover:opacity-100'
                            }`}
                    />
                    <span className="text-sm hidden lg:inline">Transactions</span>
                </Link>
                <Link
                    className={`flex items-center justify-between gap-2 p-2 rounded-lg transition-all duration-200 group ${isActive('/connect')
                        ? 'bg-green/15 text-green border border-green/30'
                        : 'hover:bg-white/[.05] border border-transparent'
                        }`}
                    href="/connect"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <svg
                            aria-hidden
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={`shrink-0 transition-opacity ${isActive('/connect')
                                ? 'text-green opacity-100'
                                : 'text-green opacity-80 group-hover:opacity-100'
                                }`}
                        >
                            <path d="M12 2v4" />
                            <path d="M12 18v4" />
                            <path d="M4.93 4.93l2.83 2.83" />
                            <path d="M16.24 16.24l2.83 2.83" />
                            <path d="M2 12h4" />
                            <path d="M18 12h4" />
                            <path d="M4.93 19.07l2.83-2.83" />
                            <path d="M16.24 7.76l2.83-2.83" />
                        </svg>
                        <span className="text-sm hidden lg:inline font-medium truncate">Connect AI</span>
                    </div>
                    <span className="hidden lg:inline text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-green/20 text-green shrink-0">
                        MCP
                    </span>
                </Link>
                <Link
                    className={`flex items-center gap-3 p-2 rounded-lg transition-all duration-200 group ${isActive('/account')
                        ? 'bg-green/10 text-green'
                        : 'hover:bg-white/[.05]'
                        }`}
                    href="/account"
                >
                    <Image
                        aria-hidden
                        src="/account.svg"
                        alt="Account icon"
                        width={16}
                        height={16}
                        className={`image-black transition-opacity ${isActive('/account')
                            ? 'opacity-100'
                            : 'opacity-70 group-hover:opacity-100'
                            }`}
                    />
                    <span className="text-sm hidden lg:inline">Account</span>
                </Link>
                <Link
                    className="flex items-center gap-3 p-2 rounded-lg transition-all duration-200 group  
                     hover:bg-white/[.05]"
                    href="/docs"
                >
                    <Image
                        aria-hidden
                        src="/docs.svg"
                        alt="Documentation icon"
                        width={16}
                        height={16}
                        className="image-black transition-opacity opacity-70 group-hover:opacity-100"
                    />
                    <span className="text-sm hidden lg:inline">Docs</span>
                </Link>
            </div>
        </aside>
    );
}
