export default function Loading() {
    return (
        <main className="pt-0 md:pt-12 pb-24 md:pb-6 sm:ml-20 lg:ml-[max(16.66%,100px)] fade-in">
            <div className="max-w-7xl mx-auto p-4 md:p-6">
                <div className="flex justify-center items-center min-h-[60vh]">
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-6 h-6 border-2 border-green border-t-transparent rounded-full animate-spin" />
                        <p className="text-white/40 text-sm">Loading transactions...</p>
                    </div>
                </div>
            </div>
        </main>
    );
}
