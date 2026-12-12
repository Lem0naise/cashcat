'use server';

import { Resend } from 'resend';

export async function joinWaitlist(email: string) {
    if (!email) {
        return { error: 'Email is required' };
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
        return { error: 'Waitlist is not configured on this server.' };
    }

    try {
        const resend = new Resend(apiKey);
        const { error } = await resend.contacts.create({
            email,
            audienceId: process.env.RESEND_AUDIENCE_ID || 'YOUR_AUDIENCE_ID',
        });

        if (error) {
            console.error('Resend API Error:', error);
            return { error: 'Failed to join waitlist. Please try again later.' };
        }

        return { success: true };
    } catch (e: any) {
        console.error('Waitlist Error:', e);
        return { error: 'An unexpected error occurred.' };
    }
}
