import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        // Microsoft Graph Command Line Tools (Supports Personal & Org accounts)
        // This is a very standard First-Party-but-Public ID that allows Personal login.
        const CLIENT_ID = '14d82eec-204b-4c2f-b7e8-296a70dab67e';
        const SCOPE = 'offline_access https://graph.microsoft.com/Mail.Read openid email profile';

        const params = new URLSearchParams({
            client_id: CLIENT_ID,
            scope: SCOPE
        });

        const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/devicecode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params
        });

        const data = await res.json();

        if (!res.ok) {
            return NextResponse.json({ error: data.error_description || "Init failed" }, { status: 400 });
        }

        return NextResponse.json({
            ...data,
            client_id: CLIENT_ID // Return ID so frontend knows what to use later
        });

    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
