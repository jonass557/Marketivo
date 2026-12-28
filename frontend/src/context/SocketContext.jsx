import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import axios from 'axios';
import { Phone, Video, PhoneOff, Mic, MicOff, VideoOff, PhoneIncoming } from 'lucide-react';
import AuthContext from './AuthContext';
import API_URL, { BACKEND_DIRECT_URL } from '../config/api';

const RTC_ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

const SocketContext = createContext({
  socket: null,
  connected: false,
  callState: 'idle',
  startCall: async () => {},
  endCall: () => {}
});

export const useSocket = () => useContext(SocketContext);

const getSocketTargetUrl = () => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.')) {
      return 'http://localhost:5000';
    }
  }
  // Toujours connecter Socket.IO directement au serveur backend Render (le proxy Vercel ne supporte pas WebSockets)
  return BACKEND_DIRECT_URL;
};

export const SocketProvider = ({ children }) => {
  const { user } = useContext(AuthContext);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);

  // État global des appels Audio & Vidéo WebRTC (fonctionne sur TOUTES les pages & dashboards)
  const [callState, setCallState] = useState('idle'); // 'idle' | 'calling' | 'incoming' | 'active'
  const [callType, setCallType] = useState('audio'); // 'audio' | 'video'
  const [peerUser, setPeerUser] = useState(null); // { id, name, conversationId }
  const [callError, setCallError] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const incomingOfferRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const callTimerRef = useRef(null);
  const callStateRef = useRef('idle');
  const peerUserRef = useRef(null);

  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => { peerUserRef.current = peerUser; }, [peerUser]);

  const myUserId = String(user?.id || user?._id || '');

  // Attacher les flux vidéo/audio quand le DOM de l'overlay apparaît
  useEffect(() => {
    if (callState !== 'idle') {
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      if (remoteVideoRef.current && remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }
      if (remoteAudioRef.current && remoteStreamRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
      }
    }
  }, [callState, callType]);

  // Minuteur d'appel actif
  useEffect(() => {
    if (callState === 'active') {
      setCallDuration(0);
      callTimerRef.current = setInterval(() => setCallDuration((s) => s + 1), 1000);
    } else {
      clearInterval(callTimerRef.current);
      setCallDuration(0);
    }
    return () => clearInterval(callTimerRef.current);
  }, [callState]);

  // Envoi de signal WebRTC double canal (Socket.IO temps réel + REST fallback garanti)
  const emitSignal = useCallback(async (toUserId, event, payload = {}) => {
    if (!toUserId) return;
    const body = { ...payload, toUserId: String(toUserId), fromUserId: myUserId, fromName: user?.fullName || 'Utilisateur' };
    try {
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit(event, body);
      }
    } catch (_) {}
    if (user?.token) {
      axios.post(`${API_URL}/api/chat/call-signal`, { toUserId: String(toUserId), event, payload: body }, {
        headers: { Authorization: `Bearer ${user.token}` }
      }).catch(() => {});
    }
  }, [myUserId, user?.fullName, user?.token]);

  const cleanupCall = useCallback((notifyRemote = false) => {
    const target = peerUserRef.current;
    const stateNow = callStateRef.current;
    if (notifyRemote && target?.id) {
      emitSignal(target.id, stateNow === 'incoming' ? 'call:reject' : 'call:end', {
        conversationId: target.conversationId || null
      });
    }
    if (peerRef.current) {
      try { peerRef.current.close(); } catch (_) {}
      peerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    incomingOfferRef.current = null;
    pendingCandidatesRef.current = [];
    clearInterval(callTimerRef.current);
    setCallState('idle');
    setPeerUser(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setCallError('');
  }, [emitSignal]);

  const handleIncomingSignal = useCallback(async (event, data) => {
    if (!data) return;
    if (event === 'call:offer') {
      if (callStateRef.current !== 'idle') {
        emitSignal(data.fromUserId, 'call:reject', { reason: 'Occupé sur un autre appel' });
        return;
      }
      incomingOfferRef.current = data.offer;
      pendingCandidatesRef.current = [];
      setCallType(data.callType === 'video' ? 'video' : 'audio');
      setPeerUser({
        id: String(data.fromUserId),
        name: data.fromName || 'Interlocuteur',
        conversationId: data.conversationId || null
      });
      setCallError('');
      setCallState('incoming');
    } else if (event === 'call:answer') {
      try {
        if (peerRef.current && data.answer && peerRef.current.signalingState !== 'stable') {
          await peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
          for (const cand of pendingCandidatesRef.current) {
            await peerRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingCandidatesRef.current = [];
          setCallState('active');
        }
      } catch (_) {}
    } else if (event === 'call:ice-candidate') {
      try {
        if (data.candidate) {
          if (peerRef.current && peerRef.current.remoteDescription) {
            await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
          } else {
            pendingCandidatesRef.current.push(data.candidate);
          }
        }
      } catch (_) {}
    } else if (event === 'call:reject' || event === 'call:end') {
      cleanupCall(false);
    }
  }, [cleanupCall, emitSignal]);

  // Initialisation Socket.IO directe vers le backend
  useEffect(() => {
    let active = true;
    const initSocket = async () => {
      try {
        const { io } = await import('socket.io-client');
        const target = getSocketTargetUrl();
        const newSocket = io(target, {
          autoConnect: true,
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 2000,
          transports: ['polling', 'websocket']
        });

        if (!active) {
          newSocket.close();
          return;
        }

        socketRef.current = newSocket;
        newSocket.on('connect', () => setConnected(true));
        newSocket.on('disconnect', () => setConnected(false));
        newSocket.on('connect_error', () => setConnected(false));

        setSocket(newSocket);
      } catch (error) {
        console.warn('Socket.io non disponible:', error.message);
      }
    };

    initSocket();
    return () => {
      active = false;
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, []);

  // Rejoindre les rooms utilisateur/admin dès que connecté
  useEffect(() => {
    if (socket && connected && myUserId) {
      socket.emit('join', myUserId);
      if (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') {
        socket.emit('joinAdmin');
      }
    }
  }, [socket, connected, myUserId, user?.role]);

  // Écouter les signaux d'appel WebRTC via Socket.IO
  useEffect(() => {
    if (!socket) return;
    const onOffer = (d) => handleIncomingSignal('call:offer', d);
    const onAnswer = (d) => handleIncomingSignal('call:answer', d);
    const onIce = (d) => handleIncomingSignal('call:ice-candidate', d);
    const onReject = (d) => handleIncomingSignal('call:reject', d);
    const onEnd = (d) => handleIncomingSignal('call:end', d);

    socket.on('call:offer', onOffer);
    socket.on('call:answer', onAnswer);
    socket.on('call:ice-candidate', onIce);
    socket.on('call:reject', onReject);
    socket.on('call:end', onEnd);

    return () => {
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice-candidate', onIce);
      socket.off('call:reject', onReject);
      socket.off('call:end', onEnd);
    };
  }, [socket, handleIncomingSignal]);

  // Polling HTTP de secours pour la signalisation d'appel (si WebSocket déconnecté ou pendant l'appel)
  useEffect(() => {
    if (!user?.token || !myUserId) return;
    const shouldPollFast = !connected || callState === 'calling' || callState === 'incoming';
    const intervalMs = shouldPollFast ? 2500 : 8000;

    const timer = setInterval(async () => {
      try {
        const { data } = await axios.get(`${API_URL}/api/chat/call-signal/poll`, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        const list = data?.signals || [];
        for (const sig of list) {
          await handleIncomingSignal(sig.event, sig.payload);
        }
      } catch (_) {}
    }, intervalMs);

    return () => clearInterval(timer);
  }, [user?.token, myUserId, connected, callState, handleIncomingSignal]);

  // Démarrer un appel Audio ou Vidéo
  const startCall = useCallback(async ({ toUserId, toName = 'Contact', type = 'audio', conversationId = null }) => {
    if (!toUserId) {
      throw new Error('Destinataire de l\'appel introuvable.');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Votre navigateur ne supporte pas les appels audio/vidéo (HTTPS requis).');
    }

    const safeType = type === 'video' ? 'video' : 'audio';
    setCallError('');
    setCallType(safeType);
    setPeerUser({ id: String(toUserId), name: toName, conversationId });
    setCallState('calling');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: safeType === 'video'
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection(RTC_ICE_SERVERS);
      peerRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          emitSignal(toUserId, 'call:ice-candidate', { candidate: e.candidate });
        }
      };

      pc.ontrack = (e) => {
        const [remStream] = e.streams;
        remoteStreamRef.current = remStream;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remStream;
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await emitSignal(toUserId, 'call:offer', {
        conversationId,
        callType: safeType,
        offer
      });
    } catch (err) {
      cleanupCall(false);
      throw new Error(err.message || 'Impossible d\'accéder au micro ou à la caméra.');
    }
  }, [emitSignal, cleanupCall]);

  // Accepter un appel entrant
  const acceptIncomingCall = async () => {
    const target = peerUserRef.current;
    const offer = incomingOfferRef.current;
    if (!target?.id || !offer) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video'
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection(RTC_ICE_SERVERS);
      peerRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          emitSignal(target.id, 'call:ice-candidate', { candidate: e.candidate });
        }
      };

      pc.ontrack = (e) => {
        const [remStream] = e.streams;
        remoteStreamRef.current = remStream;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remStream;
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      for (const cand of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await emitSignal(target.id, 'call:answer', {
        conversationId: target.conversationId,
        answer
      });

      setCallState('active');
    } catch (err) {
      setCallError('Autorisez le micro/caméra pour répondre.');
      cleanupCall(true);
    }
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsMuted((prev) => !prev);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getVideoTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsCameraOff((prev) => !prev);
  };

  const fmtDur = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <SocketContext.Provider value={{ socket, connected, callState, startCall, endCall: () => cleanupCall(true) }}>
      {children}

      {/* Overlay global d'appel Audio & Vidéo WebRTC (toujours actif pour recevoir les appels partout) */}
      <audio ref={remoteAudioRef} autoPlay className="hidden" />
      {callState !== 'idle' && (
        <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 text-white rounded-3xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-orange-600 to-indigo-600 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {callType === 'video' ? <Video size={20} /> : <Phone size={20} />}
                <div>
                  <h3 className="font-bold text-sm">{peerUser?.name || 'Interlocuteur'}</h3>
                  <p className="text-[11px] text-white/85">
                    {callState === 'calling' && `Appel ${callType === 'video' ? 'vidéo' : 'audio'} en cours...`}
                    {callState === 'incoming' && `Appel ${callType === 'video' ? 'vidéo' : 'audio'} entrant...`}
                    {callState === 'active' && `En communication • ${fmtDur(callDuration)}`}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold">
                {callType === 'video' ? 'Vidéo HD' : 'Audio'}
              </span>
            </div>

            <div className="p-5 space-y-4">
              {callType === 'video' ? (
                <div className="relative bg-black rounded-2xl overflow-hidden aspect-video border border-slate-700">
                  <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-28 h-24 sm:w-36 sm:h-28 object-cover rounded-xl border-2 border-white/70 absolute bottom-3 right-3 bg-slate-800 shadow-lg"
                  />
                </div>
              ) : (
                <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
                  <div className={`w-20 h-20 rounded-full bg-gradient-to-br from-orange-500 to-indigo-600 flex items-center justify-center shadow-lg ${callState !== 'active' ? 'animate-pulse' : ''}`}>
                    {callState === 'incoming' ? <PhoneIncoming size={34} /> : <Phone size={34} />}
                  </div>
                  <p className="text-lg font-bold">{peerUser?.name || 'Interlocuteur'}</p>
                  <p className="text-xs text-slate-300">
                    {callState === 'calling' && 'Sonnerie en cours... En attente de réponse'}
                    {callState === 'incoming' && 'Appuyez sur Répondre pour démarrer la conversation'}
                    {callState === 'active' && `Appel audio actif • ${fmtDur(callDuration)}`}
                  </p>
                </div>
              )}

              {callError && <p className="text-xs text-red-400 text-center">{callError}</p>}

              <div className="flex items-center justify-center gap-4 pt-2">
                {callState === 'incoming' ? (
                  <>
                    <button
                      type="button"
                      onClick={acceptIncomingCall}
                      className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center gap-2 shadow-lg"
                    >
                      {callType === 'video' ? <Video size={18} /> : <Phone size={18} />} Répondre
                    </button>
                    <button
                      type="button"
                      onClick={() => cleanupCall(true)}
                      className="px-6 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm flex items-center gap-2 shadow-lg"
                    >
                      <PhoneOff size={18} /> Refuser
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className={`p-3.5 rounded-full transition ${isMuted ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'}`}
                      title={isMuted ? 'Activer le micro' : 'Couper le micro'}
                    >
                      {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                    </button>
                    {callType === 'video' && (
                      <button
                        type="button"
                        onClick={toggleCamera}
                        className={`p-3.5 rounded-full transition ${isCameraOff ? 'bg-amber-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'}`}
                        title={isCameraOff ? 'Activer la caméra' : 'Couper la caméra'}
                      >
                        {isCameraOff ? <VideoOff size={20} /> : <Video size={20} />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => cleanupCall(true)}
                      className="px-6 py-3.5 rounded-full bg-red-600 hover:bg-red-500 text-white font-bold text-sm flex items-center gap-2 shadow-lg"
                    >
                      <PhoneOff size={20} /> Raccrocher
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </SocketContext.Provider>
  );
};

export default SocketContext;
