import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { device_code, client_id } = await request.json();

        if (!device_code || !client_id) return NextResponse.json({ error: "Missing params" }, { status: 400 });

        const params = new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            client_id: client_id,
            device_code: device_code
        });

        const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params
        });

        const data = await res.json();

        if (data.error) {
            // "authorization_pending" is expected while waiting
            return NextResponse.json({ status: 'pending', error: data.error });
        }

        let email = 'unknown';
        if (data.id_token) {
            try {
                const payload = data.id_token.split('.')[1];
                const decoded = JSON.parse(Buffer.from(payload, 'base64').toString());
                email = decoded.email || decoded.preferred_username || 'unknown';
            } catch (e) {
                console.error("Decode ID Token error", e);
            }
        }

        return NextResponse.json({
            status: 'success',
            refresh_token: data.refresh_token,
            access_token: data.access_token,
            client_id: client_id,
            email: email
        });

    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
