import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    try {
        const { email, refreshToken, clientId, days } = await request.json();

        if (!refreshToken || !clientId) {
            return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
        }

        console.log(`Processing: Email=${email}, ClientID=${clientId}, TokenLength=${refreshToken?.length}`);

        // 1. Get Access Token from Refresh Token
        // Scope is optional for refresh token grant and sometimes causes issues if mismatch
        const bodyParams = new URLSearchParams({
            client_id: clientId,
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            // Removed scope to see if it fixes "malformed" error
        });

        const tokenResponse = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: bodyParams
        });

        const tokenData = await tokenResponse.json();

        if (!tokenResponse.ok) {
            console.error("Token Error Details:", JSON.stringify(tokenData, null, 2));
            // Log body params but mask token for security (or just length)
            console.error("Sent ClientID:", clientId);
            return NextResponse.json({
                error: `Token refresh failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`
            }, { status: 400 });
        }

        const accessToken = tokenData.access_token;

        // 3. Query Graph API
        // Fetch latest 10 emails regardless of date
        const mailResponse = await fetch(`https://graph.microsoft.com/v1.0/me/messages?$select=receivedDateTime,from,subject,bodyPreview,body&$top=10&$orderby=receivedDateTime desc`, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'ConsistencyLevel': 'eventual'
            }
        });

        const mailData = await mailResponse.json();

        if (!mailResponse.ok) {
            console.error("Graph API Error:", mailData);
            return NextResponse.json({
                error: `Graph API failed: ${mailData.error?.message || 'Unknown error'}`
            }, { status: 400 });
        }

        const emails = mailData.value || [];
        const count = emails.length;

        return NextResponse.json({
            success: true,
            emailsFound: count,
            emails: emails,
            message: `Found ${count} emails`
        });

    } catch (error: any) {
        console.error("Server Error:", error);
        return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
    }
}
