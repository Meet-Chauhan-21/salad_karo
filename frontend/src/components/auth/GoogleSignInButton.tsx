import React, { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, AuthUser } from '@/contexts/AuthContext';
import { GOOGLE_CLIENT_ID } from '@/lib/google';

interface Props {
  onSuccess: (user: AuthUser, isNewUser?: boolean) => void;
  text?: 'signin_with' | 'signup_with' | 'continue_with';
  oneTap?: boolean;
}

/**
 * One-click Google sign-in. The Google ID token is verified on the server and the user is
 * logged in (or created) in a single request — no extra "complete profile" step.
 */
const GoogleSignInButton: React.FC<Props> = (props) => (GOOGLE_CLIENT_ID ? <GoogleButton {...props} /> : null);

const GoogleButton: React.FC<Props> = ({ onSuccess, text = 'continue_with', oneTap = true }) => {
  const { googleLogin } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <div className="relative w-full">
      <div className={`flex w-full justify-center [&>div]:w-full [&_iframe]:!w-full ${busy ? 'pointer-events-none opacity-40' : ''}`}>
        <GoogleLogin
          onSuccess={async ({ credential }) => {
            if (!credential) return;
            setBusy(true);
            const res = await googleLogin(credential);
            setBusy(false);
            if (res.ok) onSuccess(res.user, res.isNewUser);
            else toast.error(res.error);
          }}
          onError={() => toast.error('Google sign-in was cancelled or failed')}
          useOneTap={oneTap}
          auto_select={oneTap}
          itp_support
          text={text}
          shape="rectangular"
          size="large"
          width="360"
          logo_alignment="center"
        />
      </div>
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm font-semibold text-ink-700">
          <Loader2 className="h-4 w-4 animate-spin" /> Signing you in…
        </div>
      )}
    </div>
  );
};

export default GoogleSignInButton;
