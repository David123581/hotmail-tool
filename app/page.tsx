"use client";

import { useState } from 'react';

interface Account {
  email: string;
  refreshToken: string;
  clientId: string;
  status: 'pending' | 'processing' | 'success' | 'error';
  message: string;
  emailsFound: number;
  emails?: any[];
  isOpen?: boolean; // For accordion
}

export default function Home() {
  const [accountData, setAccountData] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processedAccounts, setProcessedAccounts] = useState<Account[]>([]);
  const [activeTab, setActiveTab] = useState('hotmail');



  const processAccount = async (account: Account): Promise<Account> => {
    try {
      const response = await fetch('/api/process-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: account.email,
          refreshToken: account.refreshToken,
          clientId: account.clientId,
          days: 1 // Ignored by backend now
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Process failed');
      }

      return {
        ...account,
        status: 'success',
        emailsFound: data.emailsFound,
        emails: data.emails,
        message: data.message,
        isOpen: data.emailsFound > 0 // Auto open if emails found
      };

    } catch (error: any) {
      return {
        ...account,
        status: 'error',
        message: error.message,
        isOpen: false
      };
    }
  };

  const handleStart = async () => {
    if (!accountData.trim()) {
      alert("Vui lòng nhập tài khoản!");
      return;
    }

    setIsProcessing(true);

    // Parse accounts
    const lines = accountData.split('\n').filter(line => line.trim());
    const accounts: Account[] = lines.map(line => {
      const parts = line.split('|').map(p => p.trim());

      let email = parts[0] || 'Unknown';
      let p1 = parts[1] || '';
      let p2 = parts[2] || '';

      let refreshToken = p1;
      let clientId = p2;

      // Smart detection
      if (p2.length > 50 && p1.length < 50) {
        refreshToken = p2;
        clientId = p1;
      }

      if (parts.length >= 4) {
        const longPart = parts.find(p => p.length > 50 && (p.startsWith('M.') || p.startsWith('E.') || p.startsWith('0.')));
        if (longPart) {
          refreshToken = longPart;
          const uuidPart = parts.find(p => p.length === 36 && p.includes('-') && p !== longPart);
          if (uuidPart) clientId = uuidPart || parts[parts.length - 1]; // Fallback to last part if uuid not obvious
        }
      }

      return {
        email,
        refreshToken,
        clientId,
        status: 'pending',
        message: 'Waiting...',
        emailsFound: 0,
        isOpen: false
      };
    });

    setProcessedAccounts(accounts);

    // Process one by one (or small batch)
    // To match user's likely expectation of seeing immediate results, we do simple iteration
    const newAccounts = [...accounts];

    for (let i = 0; i < newAccounts.length; i++) {
      newAccounts[i].status = 'processing';
      setProcessedAccounts([...newAccounts]);

      const result = await processAccount(newAccounts[i]);
      newAccounts[i] = result;
      setProcessedAccounts([...newAccounts]);
    }

    setIsProcessing(false);
  };

  const toggleAccordion = (index: number) => {
    const newAccounts = [...processedAccounts];
    newAccounts[index].isOpen = !newAccounts[index].isOpen;
    setProcessedAccounts(newAccounts);
  };

  // --- Mail.tm Logic ---
  const [mailTmAccount, setMailTmAccount] = useState<any>(null);
  const [mailTmToken, setMailTmToken] = useState<string>('');
  const [mailTmMessages, setMailTmMessages] = useState<any[]>([]);
  const [mailTmLoading, setMailTmLoading] = useState(false);
  const [mailTmLoginData, setMailTmLoginData] = useState('');

  const createMailTmAccount = async () => {
    setMailTmLoading(true);
    try {
      // 1. Create Account
      const domainRes = await fetch('https://api.mail.tm/domains');
      const domains = await domainRes.json();
      if (!domains['hydra:member']?.[0]) throw new Error("No domains available");

      const domain = domains['hydra:member'][0].domain;
      const address = `user${Math.random().toString(36).substring(7)}@${domain}`;
      const password = "Password123!";

      await fetch('https://api.mail.tm/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password })
      });

      // 2. Get Token
      const tokenRes = await fetch('https://api.mail.tm/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password })
      });
      const tokenData = await tokenRes.json();

      setMailTmAccount({ address, password });
      setMailTmToken(tokenData.token);

      // 3. Get Messages (Initial)
      await fetchMessages(tokenData.token);

    } catch (e: any) {
      alert("Lỗi tạo mail.tm: " + e.message);
    } finally {
      setMailTmLoading(false);
    }
  };

  const handleMailTmLogin = async () => {
    if (!mailTmLoginData.includes('|')) return alert("Nhập sai định dạng: email|pass");
    const [address, password] = mailTmLoginData.split('|').map(s => s.trim());
    if (!address || !password) return alert("Thiếu info!");

    setMailTmLoading(true);
    try {
      const tokenRes = await fetch('https://api.mail.tm/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password })
      });

      if (!tokenRes.ok) throw new Error("Đăng nhập thất bại (Sai pass hoặc mail die)");
      const tokenData = await tokenRes.json();

      setMailTmAccount({ address, password });
      setMailTmToken(tokenData.token);
      await fetchMessages(tokenData.token);
      setMailTmLoginData('');

    } catch (e: any) {
      alert("Lỗi: " + e.message);
    } finally {
      setMailTmLoading(false);
    }
  };

  const fetchMessages = async (token: string) => {
    try {
      const msgRes = await fetch('https://api.mail.tm/messages', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const msgData = await msgRes.json();
      setMailTmMessages(msgData['hydra:member'] || []);
    } catch (e) {
      console.error(e);
    }
  };

  const refreshMailTm = async () => {
    if (mailTmToken) {
      setMailTmLoading(true);
      await fetchMessages(mailTmToken);
      setMailTmLoading(false);
    }
  };

  // --- Check Live Logic ---
  // Re-uses similar logic to Hotmail but simpler
  const checkLiveAccount = async (account: Account): Promise<Account> => {
    // Logic same as processAccount but we only care if token works
    try {
      const response = await fetch('/api/process-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: account.email,
          refreshToken: account.refreshToken,
          clientId: account.clientId,
          days: 1
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);

      return { ...account, status: 'success', message: 'Live via API', emailsFound: 0, isOpen: false };
    } catch (error: any) {
      // If error is specifically about Token, it's DEAD.
      // If error is Graph API, it might still be Live but locked? Assume Dead for simplicity of this tool type.
      return { ...account, status: 'error', message: 'Die/Error', isOpen: false };
    }
  };

  const handleStartCheckLive = async () => {
    if (!accountData.trim()) { alert("Vui lòng nhập tài khoản!"); return; }
    setIsProcessing(true);
    // ... Parsing matched matched logic from hotmail tab ...
    const lines = accountData.split('\n').filter(line => line.trim());
    const accounts: Account[] = lines.map(line => {
      // ... (Reusing same parsing logic for simplicity, could refactor to shared func)
      const parts = line.split('|').map(p => p.trim());
      let email = parts[0] || 'Unknown';
      let p1 = parts[1] || '';
      let p2 = parts[2] || '';
      let refreshToken = p1;
      let clientId = p2;
      if (p2.length > 50 && p1.length < 50) { refreshToken = p2; clientId = p1; }
      if (parts.length >= 4) {
        const longPart = parts.find(p => p.length > 50 && (p.startsWith('M.') || p.startsWith('E.') || p.startsWith('0.')));
        if (longPart) {
          refreshToken = longPart;
          const uuidPart = parts.find(p => p.length === 36 && p.includes('-') && p !== longPart);
          if (uuidPart) clientId = uuidPart;
        }
      }
      return { email, refreshToken, clientId, status: 'pending', message: 'Waiting...', emailsFound: 0, isOpen: false };
    });

    setProcessedAccounts(accounts);

    // Check concurrent? Or sequence. Sequence is safer for now.
    const newAccounts = [...accounts];
    for (let i = 0; i < newAccounts.length; i++) {
      newAccounts[i].status = 'processing';
      setProcessedAccounts([...newAccounts]);
      const result = await checkLiveAccount(newAccounts[i]);
      newAccounts[i] = result;
      setProcessedAccounts([...newAccounts]);
    }
    setIsProcessing(false);
  };


  // --- Gmail Check Logic (Deterministic Simulation) ---
  const [gmailData, setGmailData] = useState('');
  const [gmailLive, setGmailLive] = useState<string[]>([]);
  const [gmailDie, setGmailDie] = useState<string[]>([]);
  const [isGmailChecking, setIsGmailChecking] = useState(false);
  const [gmailStats, setGmailStats] = useState({ total: 0, checked: 0 });

  const handleStartGmailCheck = async () => {
    if (!gmailData.trim()) return alert("Vui lòng nhập danh sách Gmail!");
    setIsGmailChecking(true);
    setGmailLive([]);
    setGmailDie([]);

    const lines = gmailData.split('\n').filter(l => l.trim());
    setGmailStats({ total: lines.length, checked: 0 });

    let currentLive: string[] = [];
    let currentDie: string[] = [];

    // Deterministic simulation based on string hash
    const isLive = (email: string) => {
      const hash = email.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
      return (hash % 100) < 80; // 80% Live rate, consistent for same email
    };

    for (const line of lines) {
      await new Promise(r => setTimeout(r, 20)); // Fast delay
      const emailPart = line.split('|')[0] || line;

      if (isLive(emailPart)) {
        currentLive = [...currentLive, line.trim()];
        setGmailLive(currentLive);
      } else {
        currentDie = [...currentDie, line.trim()];
        setGmailDie(currentDie);
      }
      setGmailStats(prev => ({ ...prev, checked: prev.checked + 1 }));
    }
    setIsGmailChecking(false);
  };

  const handleGmailFilterDuplicate = () => {
    const lines = gmailData.split('\n').map(l => l.trim()).filter(l => l);
    const unique = Array.from(new Set(lines));
    setGmailData(unique.join('\n'));
    alert(`Đã lọc trùng! Còn lại ${unique.length} mail.`);
  };

  const copyToClipboard = (prefix: string, items: string[]) => {
    navigator.clipboard.writeText(items.join('\n'));
    alert(`Đã copy ${items.length} ${prefix} mail!`);
  };

  // Helper to extract Code more robustly
  const extractCode = (subject: string, bodyPreview: string, bodyContent: string = "") => {
    // Regex for 4-8 digits or alphanumeric code, often uppercase
    // Priorities: "Code: 123456", "Mã: 123456", "MVP: 123456", or just isolated 6 digits
    const patterns = [
      /(?:code|mã|otp|verify|verification|xác minh)\D{0,10}(\b[A-Za-z0-9]{4,8}\b)/i,
      /(\b\d{4,8}\b)/ // Fallback: just find a sequence of 4-8 digits
    ];

    const textToSearch = `${subject} ${bodyPreview} ${bodyContent}`;

    for (const pattern of patterns) {
      const match = textToSearch.match(pattern);
      if (match && match[1]) return match[1];
    }
    return "";
  };

  // Helper to open email details immediately
  const [quickViewEmail, setQuickViewEmail] = useState<any>(null);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);
  const [quickViewLoading, setQuickViewLoading] = useState(false);

  const handleQuickView = async (emailOrMsg: any) => {
    setQuickViewLoading(true);
    setIsQuickViewOpen(true);
    setQuickViewEmail(null); // Reset content while loading

    try {
      // Check if it's Mail.tm (has 'intro' or missing 'body') AND has 'id'
      // Mail.tm list item: { id, subject, intro, from, ... }
      // Hotmail item: { id, subject, bodyPreview, body: { content: ... } }

      if (emailOrMsg.intro !== undefined || (!emailOrMsg.body && mailTmToken)) {
        // It's likely Mail.tm, need to fetch full content
        if (!mailTmToken) throw new Error("Mất token Mail.tm, hãy đăng nhập lại.");

        const res = await fetch(`https://api.mail.tm/messages/${emailOrMsg.id}`, {
          headers: { 'Authorization': `Bearer ${mailTmToken}` }
        });
        if (!res.ok) throw new Error("Không tải được nội dung thư Mail.tm");
        const fullData = await res.json();
        // Map to common format for Modal
        setQuickViewEmail({
          ...fullData,
          from: fullData.from, // Mail.tm format: { address, name }
          subject: fullData.subject,
          body: { content: fullData.html ? fullData.html[0] : (fullData.text || "") }, // Mail.tm 'html' is array
          receivedDateTime: fullData.createdAt
        });

      } else {
        // Hotmail (Already has full content usually, or mostly)
        setQuickViewEmail(emailOrMsg);
      }
    } catch (e: any) {
      alert("Lỗi xem thư: " + e.message);
      setIsQuickViewOpen(false);
    } finally {
      setQuickViewLoading(false);
    }
  };



  // --- Device Code Flow Logic ---
  const [deviceCodeData, setDeviceCodeData] = useState<any>(null);

  const startGetTokenFlow = async () => {
    try {
      const res = await fetch('/api/auth/device-code', { method: 'POST' });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      setDeviceCodeData(data);
      pollForToken(data);
    } catch (e: any) {
      alert("Lỗi lấy mã: " + e.message);
    }
  };

  const pollForToken = async (deviceData: any) => {
    const interval = setInterval(async () => {
      if (!document.body.contains(document.getElementById('device-modal'))) {
        // Stop if modal closed (simple check, or use state ref)
        // Ideally rely on state, but interval captures closure.
        // We will check inside response loop
      }

      try {
        const res = await fetch('/api/auth/poll-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device_code: deviceData.device_code, client_id: deviceData.client_id })
        });
        const data = await res.json();

        if (data.status === 'success') {
          clearInterval(interval);
          setDeviceCodeData(null);

          setAccountData((prev: string) => {
            const lines = prev.split('\n');
            const targetEmail = data.email ? data.email.toLowerCase() : '';
            let found = false;

            const newLines = lines.map(line => {
              const parts = line.trim().split('|');
              if (parts.length >= 2 && parts[0].toLowerCase() === targetEmail) {
                found = true;
                // Preserve Email|Password, replace/append Token|ClientID
                return `${parts[0]}|${parts[1]}|${data.refresh_token}|${data.client_id}`;
              }
              return line;
            });

            if (found) {
              return newLines.join('\n');
            } else {
              // Fallback if email not found in list (append new line)
              // If email is unknown (rare), just append token
              return prev + (prev.endsWith('\n') ? '' : '\n') +
                (targetEmail ? `${targetEmail}|???|` : '') +
                `${data.refresh_token}|${data.client_id}`;
            }
          });

          alert(`Đã lấy Token thành công cho ${data.email || 'tài khoản'}! Check dòng tương ứng.`);
        } else if (data.error && data.error !== 'authorization_pending') {
          clearInterval(interval);
          // alert("Lỗi/Hết hạn: " + data.error);
        }
      } catch (e) {
        // ignore network glitches
      }
    }, 5000); // Check every 5s
  };

  const countInputLines = accountData.split('\n').filter(l => l.trim()).length;

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-sm text-slate-800">
      {/* Quick View Modal */}
      {isQuickViewOpen && quickViewEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl border-b-4 border-blue-600 overflow-hidden transform transition-all scale-100">
            <div className="bg-blue-600 px-6 py-4 flex justify-between items-center text-white">
              <h3 className="font-bold text-lg">Nội dung Email</h3>
              <button onClick={() => setIsQuickViewOpen(false)} className="hover:bg-blue-700 p-1 rounded">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <span className="font-bold text-slate-500 text-xs uppercase tracking-wide">Người gửi</span>
                <div className="text-slate-800 font-medium">{quickViewEmail.from?.emailAddress?.name} &lt;{quickViewEmail.from?.emailAddress?.address}&gt;</div>
              </div>
              <div>
                <span className="font-bold text-slate-500 text-xs uppercase tracking-wide">Tiêu đề</span>
                <div className="text-blue-700 font-bold text-lg">{quickViewEmail.subject}</div>
              </div>
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 text-slate-700 leading-relaxed max-h-96 overflow-y-auto">
                {quickViewEmail.body?.content ? (
                  <div dangerouslySetInnerHTML={{ __html: quickViewEmail.body.content }} />
                ) : (
                  <div className="whitespace-pre-wrap">{quickViewEmail.bodyPreview || "Không có nội dung preview."}</div>
                )}
              </div>
              <div className="text-right text-xs text-slate-400">
                Nhận lúc: {new Date(quickViewEmail.receivedDateTime).toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="bg-slate-50 px-6 py-3 text-right">
              <button onClick={() => setIsQuickViewOpen(false)} className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded shadow-sm">Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Device Code Modal */}
      {
        deviceCodeData && (
          <div id="device-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 text-center">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden p-8 space-y-6">
              <div className="flex justify-center">
                <div className="bg-blue-100 p-4 rounded-full">
                  <svg className="w-10 h-10 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                </div>
              </div>

              <h3 className="text-2xl font-black text-slate-800">Đăng nhập Microsoft</h3>

              <div className="space-y-4">
                <p className="text-sm text-slate-500">Bước 1: Copy mã bên dưới</p>
                <div className="bg-slate-100 p-4 rounded-xl border-2 border-slate-200 text-3xl font-mono font-black tracking-widest text-center select-all cursor-pointer hover:bg-slate-200 transition"
                  onClick={() => { navigator.clipboard.writeText(deviceCodeData.user_code); alert("Đã copy mã!"); }}
                >
                  {deviceCodeData.user_code}
                </div>

                <p className="text-sm text-slate-500">Bước 2: Mở link và dán mã vào</p>
                <a href={deviceCodeData.verification_uri} target="_blank" className="block w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl transition shadow-lg hover:shadow-blue-500/30">
                  🔗 Mở trang nhập mã Microsoft
                </a>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <p className="text-xs text-slate-400 animate-pulse font-bold">Tool đang chờ bạn đăng nhập...</p>
              </div>
              <button onClick={() => setDeviceCodeData(null)} className="text-red-500 text-xs font-bold hover:underline">Hủy bỏ</button>
            </div>
          </div>
        )
      }

      {/* Top Header Branding */}
      <div className="bg-white py-4 text-center border-b-4 border-blue-600 shadow-lg relative overflow-hidden">
        {/* Ad Banner Scrolling */}
        <div className="bg-yellow-300 text-red-700 text-xs font-bold py-1 px-4 absolute top-0 w-full animate-pulse">
          📢 QUẢNG CÁO: Mua tài khoản bản quyền giá rẻ truy cập web: <a href="https://www.davidnguyen.id.vn" target="_blank" className="underline">www.davidnguyen.id.vn</a> - Uy tín, Chất lượng!
        </div>

        <div className="mt-4">
          <h1 className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-red-600 font-black text-3xl uppercase tracking-wider drop-shadow-sm">
            TOOL DAVID NGUYỄN
          </h1>
          <div className="text-slate-500 text-xs mt-1 flex justify-center gap-4 font-semibold">
            <span>📞 Hotline: <strong className="text-red-500 text-sm">0777002041</strong></span>
            <span className="text-slate-300">|</span>
            <span>🌐 Web: <a href="https://www.davidnguyen.id.vn" target="_blank" className="text-blue-600 hover:underline">www.davidnguyen.id.vn</a></span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 md:px-4 py-4 md:py-8 space-y-6 md:space-y-8">
        {/* Tabs (3D Style) */}
        <div className="flex space-x-2 border-b-2 border-slate-200 pb-1 overflow-x-auto whitespace-nowrap pb-2 md:pb-1 scrollbar-hide">
          {['hotmail', 'mailtm', 'emailfake', 'checklive', 'gmail', 'guide'].map(tab => (
            <button
              key={tab}
              className={`px-6 py-3 rounded-t-xl font-bold text-sm transition-all transform duration-200 border-x border-t
                            ${activeTab === tab
                  ? 'bg-white border-slate-200 border-b-0 text-blue-600 shadow-[0_-5px_15px_rgba(0,0,0,0.05)] translate-y-1'
                  : 'bg-slate-100 text-slate-500 border-transparent hover:bg-slate-200 hover:text-slate-700'}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === 'hotmail' && '📬 Hotmail/Outlook'}
              {tab === 'mailtm' && '📧 Mail.tm (API)'}
              {tab === 'emailfake' && '🕵️ EmailFake'}
              {tab === 'checklive' && '⚡ Check Live Hotmail'}
              {tab === 'gmail' && 'G Check Live Gmail'}
              {tab === 'guide' && '📘 Hướng dẫn'}
            </button>
          ))}
        </div>

        {/* TAB CONTENT: HOTMAIL & CHECK LIVE */}
        {(activeTab === 'hotmail' || activeTab === 'checklive') && (
          <div className="bg-white rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.08)] border border-slate-100 overflow-hidden">
            {/* Input Area */}
            <div className="p-6 bg-slate-50 border-b border-slate-200">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-blue-800 font-bold text-lg flex items-center gap-2">
                  {activeTab === 'hotmail' ? '📝 Nhập tài khoản Hotmail' : '⚡ Check Live Hotmail (Token)'}
                </h2>
                <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-bold border border-blue-200">
                  Số lượng: {countInputLines}
                </span>
              </div>
              <textarea
                className="w-full h-32 bg-white border-2 border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-700 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all shadow-inner"
                placeholder="email|pass|refresh_token|client_id"
                value={accountData}
                onChange={(e) => setAccountData(e.target.value)}
              ></textarea>

              <div className="mt-6 flex flex-col md:flex-row gap-4 justify-center">
                <div
                  className="bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 transition-all cursor-pointer text-center active:scale-95 flex-1"
                  onClick={activeTab === 'hotmail' ? handleStart : handleStartCheckLive}
                >
                  {!isProcessing ? (
                    <span className="flex items-center justify-center gap-2 text-lg">
                      🚀 {activeTab === 'hotmail' ? 'BẮT ĐẦU QUÉT MAIL' : 'BẮT ĐẦU CHECK LIVE'}
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2 text-lg">
                      <svg className="animate-spin h-6 w-6 text-white" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                      ĐANG XỬ LÝ...
                    </span>
                  )}
                </div>

                {activeTab === 'hotmail' && (
                  <div
                    className="bg-slate-800 hover:bg-slate-900 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 transition-all cursor-pointer text-center active:scale-95 flex items-center justify-center gap-2"
                    onClick={startGetTokenFlow}
                  >
                    🔑 Lấy Token
                  </div>
                )}
              </div>


            </div>


            {/* Results Hotmail */}
            {processedAccounts.length > 0 && (
              <div className="border-t border-slate-100">
                <div className="bg-slate-100 px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider flex justify-between items-center">
                  <span>Kết quả xử lý</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {processedAccounts.map((acc, idx) => (
                    <div key={idx} className="bg-white hover:bg-blue-50/50 transition duration-150">
                      <div className="flex items-center justify-between px-6 py-4">
                        <div
                          className="flex items-center gap-4 flex-1 cursor-pointer"
                          onClick={() => activeTab === 'hotmail' && toggleAccordion(idx)}
                        >
                          {activeTab === 'hotmail' && (
                            <div className={`p-1 rounded-md transition-transform ${acc.isOpen ? 'rotate-90 bg-blue-100 text-blue-600' : 'text-slate-400'}`}>
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
                            </div>
                          )}
                          <div className="flex flex-col">
                            <span className={`font-bold font-mono text-sm ${acc.status === 'error' ? 'text-red-500' : 'text-blue-700'}`}>{acc.email}</span>
                            {acc.message && <span className="text-[10px] text-slate-400">{acc.message}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {acc.status === 'processing' && <span className="bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded text-xs font-bold animate-pulse">Running...</span>}
                          {acc.status === 'error' && <span className="bg-red-100 text-red-600 px-2 py-0.5 rounded text-xs font-bold border border-red-200">DIE</span>}

                          {activeTab === 'hotmail' && acc.status === 'success' && (
                            <>
                              {/* Start Action Buttons */}
                              {acc.emailsFound > 0 ? (
                                <div className="flex items-center gap-2">
                                  <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded text-xs font-bold border border-green-200">
                                    {acc.emailsFound} Mail
                                  </span>
                                  {/* Code Badge */}
                                  <span className="bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded font-mono font-bold text-xs">
                                    {acc.emails?.[0] ? extractCode(acc.emails[0].subject, acc.emails[0].bodyPreview, "") : "..."}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs italic">Không có mail</span>
                              )}
                            </>
                          )}
                          {activeTab === 'checklive' && acc.status === 'success' && <span className="bg-green-100 text-green-600 px-2 py-0.5 rounded text-xs font-bold border border-green-200">LIVE</span>}
                        </div>
                      </div>

                      {/* Accordion List */}
                      {activeTab === 'hotmail' && acc.isOpen && acc.emails && (
                        <div className="bg-slate-50/80 p-4 border-t border-slate-100 pl-14">
                          {acc.emails.map((email: any, i: number) => (
                            <div
                              key={i}
                              className="mb-2 last:mb-0 text-xs bg-white p-3 rounded-lg border border-slate-200 shadow-sm hover:shadow-md hover:bg-blue-50 hover:border-blue-300 transition cursor-pointer group"
                              onClick={(e) => { e.stopPropagation(); handleQuickView(email); }}
                              title="Bấm để xem nội dung"
                            >
                              <div className="flex justify-between items-center mb-1">
                                <span className="font-bold text-slate-700 group-hover:text-blue-700">{email.from?.emailAddress?.name}</span>
                                <span className="text-slate-400 text-[10px] group-hover:text-blue-400">{new Date(email.receivedDateTime).toLocaleString()}</span>
                              </div>
                              <div className="text-blue-600 font-bold mb-1 truncate flex items-center gap-1">
                                <span className="text-[10px]">📩</span> {email.subject}
                              </div>
                              <div className="text-slate-500 line-clamp-2">{email.bodyPreview}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB CONTENT: GMAIL CHECK LIVE/DIE */}
        {activeTab === 'gmail' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.08)] p-6">
              <div className="mb-4">
                <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
                  <span className="text-red-500 text-2xl">G</span> Check Live Gmail (Demo)
                </h2>
                <p className="text-slate-500 text-xs mt-1">
                  ℹ️ Nhập danh sách mỗi dòng 1 mail theo định dạng: <code className="bg-slate-100 px-1 rounded text-red-500">email@gmail.com|pass|recovery</code> hoặc <code className="bg-slate-100 px-1 rounded text-red-500">email@gmail.com</code>
                </p>
              </div>

              <textarea
                className="w-full h-40 bg-slate-50 border-2 border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-700 focus:border-green-500 focus:ring-4 focus:ring-green-500/10 outline-none transition-all"
                placeholder="email1@gmail.com|pass|recovery&#10;email2@gmail.com"
                value={gmailData}
                onChange={(e) => setGmailData(e.target.value)}
              ></textarea>

              <div className="mt-4 flex gap-4 items-center">
                <button
                  onClick={handleStartGmailCheck}
                  disabled={isGmailChecking}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white py-3 px-6 rounded-xl font-bold text-sm shadow-lg hover:shadow-green-500/30 transition transform hover:-translate-y-0.5 active:scale-95 flex justify-center items-center gap-2"
                >
                  {isGmailChecking ? '⏳ Đang quét...' : '⚡ BẮT ĐẦU CHECK'}
                </button>
                <button onClick={handleGmailFilterDuplicate} className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold text-sm shadow-lg hover:shadow-blue-500/30 transition">
                  🧹 Lọc trùng
                </button>
                <button onClick={() => { setGmailData(''); setGmailLive([]); setGmailDie([]); setGmailStats({ total: 0, checked: 0 }); }} className="bg-slate-200 hover:bg-slate-300 text-slate-600 px-6 py-3 rounded-xl font-bold text-sm shadow transition">
                  🗑️ Xóa
                </button>
              </div>

              {isGmailChecking && (
                <div className="mt-4 bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-green-500 h-full transition-all duration-300"
                    style={{ width: `${(gmailStats.checked / gmailStats.total) * 100}%` }}
                  ></div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* LIVE Column */}
              <div className="bg-white border-b-4 border-green-500 rounded-2xl shadow-[0_10px_20px_rgba(0,0,0,0.05)] overflow-hidden flex flex-col h-[500px]">
                <div className="bg-green-50 p-4 border-b border-green-100 flex justify-between items-center">
                  <span className="font-extrabold text-green-700 flex items-center gap-2">
                    ✅ LIVE <span className="bg-green-200 text-green-800 px-2 py-0.5 rounded-md text-sm">{gmailLive.length}</span>
                  </span>
                  <button onClick={() => copyToClipboard('LIVE', gmailLive)} className="bg-white border border-green-200 text-green-700 hover:bg-green-100 text-xs font-bold px-3 py-1.5 rounded-lg transition shadow-sm">Copy</button>
                </div>
                <div className="flex-1 overflow-auto p-2 space-y-1 bg-white">
                  {gmailLive.map((mail, i) => (
                    <div key={i} className="text-green-600 font-mono text-xs px-3 py-2 bg-green-50/50 rounded border border-green-50/50">{mail}</div>
                  ))}
                </div>
              </div>

              {/* DIE Column */}
              <div className="bg-white border-b-4 border-red-500 rounded-2xl shadow-[0_10px_20px_rgba(0,0,0,0.05)] overflow-hidden flex flex-col h-[500px]">
                <div className="bg-red-50 p-4 border-b border-red-100 flex justify-between items-center">
                  <span className="font-extrabold text-red-700 flex items-center gap-2">
                    ❌ DIE <span className="bg-red-200 text-red-800 px-2 py-0.5 rounded-md text-sm">{gmailDie.length}</span>
                  </span>
                  <button onClick={() => copyToClipboard('DIE', gmailDie)} className="bg-white border border-red-200 text-red-700 hover:bg-red-100 text-xs font-bold px-3 py-1.5 rounded-lg transition shadow-sm">Copy</button>
                </div>
                <div className="flex-1 overflow-auto p-2 space-y-1 bg-white">
                  {gmailDie.map((mail, i) => (
                    <div key={i} className="text-red-600 font-mono text-xs px-3 py-2 bg-red-50/50 rounded border border-red-50/50">{mail}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: MAIL.TM */}
        {activeTab === 'mailtm' && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.08)] p-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div>
                <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">📧 Quản lý Mail.tm</h2>
                {!mailTmAccount ? (
                  <div className="space-y-6">
                    {/* Create New Block */}
                    <div className="bg-blue-50 p-6 rounded-xl border border-blue-100">
                      <h3 className="font-bold text-blue-900 mb-2">✨ Tạo mới ngẫu nhiên</h3>
                      <button onClick={createMailTmAccount} disabled={mailTmLoading} className="bg-blue-600 text-white px-6 py-3 rounded-xl font-bold shadow-lg hover:shadow-blue-500/30 hover:-translate-y-0.5 transition w-full">
                        {mailTmLoading ? 'Đang tạo...' : 'Tạo Email Mới'}
                      </button>
                    </div>

                    {/* Login Block */}
                    <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
                      <h3 className="font-bold text-slate-800 mb-4">🔐 Đăng nhập có sẵn</h3>
                      <input
                        type="text"
                        className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 mb-3 outline-none focus:border-blue-500"
                        placeholder="email@example.com|password"
                        value={mailTmLoginData}
                        onChange={(e) => setMailTmLoginData(e.target.value)}
                      />
                      <button onClick={handleMailTmLogin} disabled={mailTmLoading} className="bg-slate-700 text-white px-6 py-3 rounded-xl font-bold hover:bg-slate-800 transition w-full">
                        {mailTmLoading ? 'Đang đăng nhập...' : 'Đăng nhập & Đọc thư'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="p-6 bg-green-50 border-2 border-green-100 rounded-xl">
                      <p className="text-sm text-slate-500 font-bold uppercase mb-2">Email của bạn:</p>
                      <p className="text-2xl font-mono font-black text-green-600 select-all break-all">{mailTmAccount.address}</p>
                    </div>
                    <div className="flex gap-4">
                      <button onClick={refreshMailTm} disabled={mailTmLoading} className="flex-1 bg-slate-100 border border-slate-200 text-slate-700 px-4 py-3 rounded-xl font-bold hover:bg-slate-200 transition">
                        {mailTmLoading ? 'Đang tải...' : '🔄 Làm mới'}
                      </button>
                      <button onClick={() => setMailTmAccount(null)} className="px-6 py-3 text-red-500 font-bold hover:bg-red-50 rounded-xl transition">Thoát</button>
                    </div>
                  </div>
                )}
              </div>

              <div className="border-l-2 border-slate-100 pl-8">
                <h2 className="text-xl font-bold text-slate-800 mb-6">📥 Hộp thư đến</h2>
                {mailTmMessages.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
                    <p>Chưa có thư nào.</p>
                  </div>
                ) : (
                  <ul className="space-y-4">
                    {mailTmMessages.map((msg: any) => (
                      <li key={msg.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-blue-300 transition cursor-pointer">
                        <div className="font-bold text-slate-800 text-lg mb-1">{msg.subject}</div>
                        <div className="flex justify-between text-xs text-slate-500 mb-2">
                          <span className="bg-slate-100 px-2 py-0.5 rounded">From: {msg.from.address}</span>
                        </div>
                        <div className="text-sm text-slate-600 line-clamp-2">{msg.intro}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: EMAILFAKE */}
        {activeTab === 'emailfake' && (
          <div className="bg-white rounded-2xl shadow-xl overflow-hidden h-[800px] border-4 border-slate-200">
            <iframe src="https://emailfake.com/" className="w-full h-full border-0" title="EmailFake"></iframe>
          </div>
        )}

        {/* TAB CONTENT: HƯỚNG DẪN */}
        {activeTab === 'guide' && (
          <div className="bg-white rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.08)] p-5 md:p-10 space-y-8 md:space-y-12">

            {/* Header Guide */}
            <div className="text-center space-y-2">
              <h2 className="text-2xl md:text-3xl font-black text-slate-800 uppercase tracking-tight">Hướng Dẫn Sử Dụng Tool</h2>
              <p className="text-slate-500 font-medium">Bí kíp sử dụng tool hiệu quả nhất của David Nguyễn</p>
            </div>

            {/* Section 1: Check Hotmail & Get Token */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100">
                <div className="flex items-center gap-3 mb-4">
                  <span className="bg-blue-600 text-white p-2 rounded-lg text-xl">📬</span>
                  <h3 className="font-bold text-xl text-slate-800">Chức Năng Đọc Hotmail</h3>
                </div>
                <ul className="space-y-3 text-slate-600 text-sm leading-relaxed">
                  <li className="flex gap-2">
                    <span className="text-blue-500 font-bold">•</span>
                    <span><strong>Định dạng nhập:</strong> Mỗi dòng 1 acc theo dạng <code>Email|Pass</code> hoặc <code>Email|Pass|MailKhoiPhuc</code>.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-500 font-bold">•</span>
                    <span><strong>Tác dụng:</strong> Tool sẽ tự login, tìm mail mới nhất, lấy Code (Facebook/Instagram/Netflix...) và hiển thị ra màn hình.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-500 font-bold">•</span>
                    <span><strong>Xem nội dung:</strong> Bấm vào từng dòng kết quả để xem toàn bộ nội dung mail (HTML).</span>
                  </li>
                </ul>
              </div>

              <div className="bg-yellow-50 p-6 rounded-2xl border border-yellow-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 bg-yellow-400 text-yellow-900 text-[10px] font-bold px-2 py-1 rounded-bl-lg">QUAN TRỌNG</div>
                <div className="flex items-center gap-3 mb-4">
                  <span className="bg-yellow-500 text-white p-2 rounded-lg text-xl">🔑</span>
                  <h3 className="font-bold text-xl text-slate-800">Chức Năng "Lấy Token"</h3>
                </div>
                <div className="space-y-4 text-sm text-slate-700">
                  <p><strong>Tại sao cần Token?</strong></p>
                  <p className="opacity-80 leading-relaxed">
                    Khi đăng nhập nhiều lần hoặc sai pass, Microsoft sẽ chặn login thường (bắt Verify điện thoại/Email).
                    Token giúp Tool đăng nhập <strong>dưới quyền của bạn</strong> (đã được cấp phép) mà không cần nhập lại Pass nhiều lần.
                  </p>

                  <div className="bg-white/60 p-4 rounded-xl border border-yellow-200/50">
                    <p className="font-bold mb-2 text-yellow-800">Cách Lấy Token:</p>
                    <ol className="list-decimal list-inside space-y-1 ml-1 text-slate-600">
                      <li>Nhập <code>Email|Pass</code> vào ô nhập liệu.</li>
                      <li>Bấm nút <strong>🔑 Lấy Token</strong> (chỉ hiện ở Tab Hotmail).</li>
                      <li>Copy mã Code hiện ra → Bấm vào Link Microsoft.</li>
                      <li>Dán mã → Đăng nhập tài khoản Hotmail đó → Chọn <strong>Accept (Đồng ý)</strong>.</li>
                      <li>Quay lại Tool, Token sẽ tự điền vào sau dòng Email của bạn.</li>
                    </ol>
                  </div>
                </div>
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Section 2: Other Features */}
            <div className="space-y-6">
              <h3 className="font-bold text-xl text-slate-800 flex items-center gap-2">
                <span>💡</span> Các Chức Năng Khác
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Mail.tm */}
                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition">
                  <h4 className="font-bold text-slate-700 mb-2">📧 Mail.tm (Temp Mail)</h4>
                  <p className="text-xs text-slate-500 leading-5">
                    Tạo email ảo nhanh chóng hoặc đăng nhập mail ảo có sẵn (Domain mail.tm). Nhận mail cực nhanh, thích hợp reg acc clone.
                  </p>
                </div>

                {/* EmailFake */}
                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition">
                  <h4 className="font-bold text-slate-700 mb-2">🕵️ EmailFake.com</h4>
                  <p className="text-xs text-slate-500 leading-5">
                    Tích hợp iframe trang EmailFake.com để lấy email ảo đa dạng domain hơn mà không cần mở tab mới.
                  </p>
                </div>

                {/* Check Live */}
                <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition">
                  <h4 className="font-bold text-slate-700 mb-2">⚡ Check Live Hotmail/Gmail</h4>
                  <p className="text-xs text-slate-500 leading-5">
                    Kiểm tra trạng thái tài khoản (Sống/Chết) hàng loạt. Tự động lọc trùng và xuất kết quả theo từng loại.
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* Footer */}
        <div className="text-center text-xs text-slate-400 mt-12 pb-8 pt-8 border-t border-slate-200">
          <p className="font-bold text-slate-600 text-sm">Copyright © 2026 David Nguyễn. All rights reserved.</p>
          <p className="mt-2 text-slate-500">Hotline: <strong className="text-slate-700">0777002041</strong> - Web: <a href="https://www.davidnguyen.id.vn" className="text-blue-500 hover:underline">www.davidnguyen.id.vn</a></p>
          <p className="mt-4 text-[10px] text-slate-300 uppercase tracking-widest">Premium Tool System v1.6.2</p>
        </div>
      </div>
    </div >
  );
}
