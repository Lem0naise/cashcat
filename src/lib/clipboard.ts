/**
 * Copies text to the clipboard across both secure (HTTPS / localhost) and
 * plain HTTP contexts (e.g. staging/self-hosted IPs) where navigator.clipboard
 * is unavailable.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // Fall through to textarea fallback
        }
    }

    if (typeof document === 'undefined') return false;

    try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '0';
        textarea.style.left = '0';
        textarea.style.width = '1px';
        textarea.style.height = '1px';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);

        const selection = document.getSelection();
        const prevRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, text.length);

        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);

        if (prevRange && selection) {
            selection.removeAllRanges();
            selection.addRange(prevRange);
        }

        return copied;
    } catch {
        return false;
    }
}
