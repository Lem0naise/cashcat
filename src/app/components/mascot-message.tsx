import { useTransactions } from '../hooks/useTransactions';
import { useAssignments } from '../hooks/useAssignments';
import { useEffect, useMemo, useState } from 'react';

const MESSAGE_POOLS = {
    welcome: [
        "Welcome to CashCat! Let's track some pennies!",
        "Ready to master your money? Let's start today!",
        "New account, new goals. Welcome to the den!",
        "Time to get those finances purr-fectly organized!",
        "CashCat is here to help you guard your stash.",
        "I've got my eye on your goals! Let's get started.",
        "CashCat's scratching post is ready for some data!",
        "Welcome! I promise not to knock your budget off the table.",
        "Let's make some financial magic happen together!",
        "CashCat is suited up and ready to crunch some numbers."
    ],
    start: [
        "Purr-fect start! Keep adding your transactions.",
        "Every penny counts! You're doing great so far.",
        "Small steps lead to big piles of yarn... or cash!",
        "Building a habit is the hardest part. You've got this!",
        "CashCat is impressed by your early hustle.",
        "I'm keeping a tally of your progress right here!",
        "Steady paws win the race. Keep it up!",
        "You're making CashCat's whiskers twitch with joy.",
        "That's some fine bookkeeping! Let's keep the momentum.",
        "I'm tailing your expenses - great job staying on top!"
    ],
    consistent: [
        "You're a cool cat when it comes to money.",
        "Look at that consistency! Your wallet is smiling.",
        "You've got the whiskers for this budgeting thing.",
        "Your financial future is looking bright and shiny!",
        "CashCat gives your discipline a big thumbs up.",
        "You're making this look easy. I'm proud of you!",
        "No cat-napping on this budget! You're focused.",
        "I've never seen a human with such sharp instincts.",
        "CashCat is taking notes on your financial mastery.",
        "You're definitely the alpha of this budget."
    ],
    master: [
        "CashCat is proud of your progress. You're on fire!",
        "Absolute legend! Your discipline is unmatched.",
        "Top of the food chain! You've mastered your budget.",
        "Is it getting hot in here? Because your streak is sizzling!",
        "CashCat is officially retiring... you've got this handled!",
        "I'm doing a victory lap for your massive streak!",
        "You've got the Midas touch (and the CashCat seal of approval).",
        "Your bank account is looking like a high-score screen!",
        "CashCat bows down to the master of the monthly spend.",
        "You're not just tracking money; you're building an empire!"
    ]
};

interface MascotMessageProps {
    hiddenOnMobile?: boolean;
}

export default function MascotMessage({ hiddenOnMobile = false }: MascotMessageProps) {
    const { data: allTransactions = [] } = useTransactions();
    const { data: allAssignments = [] } = useAssignments();
    const [showMascotMessage, setShowMascotMessage] = useState(true);
    const [mobileExpanded, setMobileExpanded] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const applySetting = () => {
            const raw = localStorage.getItem('showMascotMessage');
            setShowMascotMessage(raw === null ? true : raw === 'true');
        };

        applySetting();

        const onSettingChanged = () => applySetting();
        window.addEventListener('showMascotMessageChanged', onSettingChanged);
        window.addEventListener('storage', onSettingChanged);

        return () => {
            window.removeEventListener('showMascotMessageChanged', onSettingChanged);
            window.removeEventListener('storage', onSettingChanged);
        };
    }, []);

    // Calculate a combined set of days the user has been active
    const streak = useMemo(() => {
        const uniqueDays = new Set<string>();

        allTransactions.forEach(t => uniqueDays.add(t.created_at.split('T')[0]));
        allAssignments.forEach(a => {
            if (a.created_at) uniqueDays.add(a.created_at.split('T')[0]);
        });

        return uniqueDays.size;
    }, [allTransactions, allAssignments]);

    const message = useMemo(() => {
        let pool = MESSAGE_POOLS.welcome;
        if (streak > 0 && streak < 5) pool = MESSAGE_POOLS.start;
        else if (streak >= 5 && streak < 15) pool = MESSAGE_POOLS.consistent;
        else if (streak >= 15) pool = MESSAGE_POOLS.master;

        return pool[Math.floor(Math.random() * pool.length)];
    }, [streak]);

    if (!showMascotMessage) return null;

    return (
        <>
            {/* Slim single-line mobile bar (auto-hidden when active red Fix Now alerts are showing) */}
            {!hiddenOnMobile && (
                <button
                    type="button"
                    onClick={() => setMobileExpanded(prev => !prev)}
                    className="md:hidden w-full flex flex-col items-center justify-center py-1.5 px-3 mb-2 rounded-xl bg-white/[.03] border border-white/[.07] text-xs text-white/65 hover:bg-white/[.06] transition-colors"
                >
                    <span className="flex items-center gap-1.5">
                        <span aria-hidden="true">🐾</span>
                        <span>
                            <span className="text-green font-bold tabular-nums">{streak}</span>{' '}
                            day{streak === 1 ? '' : 's'} budgeted
                        </span>
                    </span>
                    {mobileExpanded && (
                        <span className="text-[11px] text-white/55 mt-1 text-center">{message}</span>
                    )}
                </button>
            )}

            {/* Desktop layout */}
            <div className="hidden md:flex items-center gap-4 bg-transparent p-0 m-0">
                <div className="flex-1">
                    <h3 className="text-white font-bold text-sm flex items-center gap-2 text-center">
                        {message}
                        <span className="text-base">🐾</span>
                    </h3>
                    <p className="text-white/60 text-xs mt-0.5 text-center">
                        You&apos;ve budgeted for <span className="text-green font-bold">{streak}</span> days.
                    </p>
                </div>
            </div>
        </>
    );
}
