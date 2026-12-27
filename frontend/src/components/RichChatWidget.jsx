import React, { useState, useEffect, useContext, useRef } from 'react';
import {
  X, Send, Mic, Square, Phone, Video, PhoneOff, Smile, Trash2,
  Loader, Volume2, MicOff, VideoOff, MessageCircle
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

const EMOJI_LIST = ['😀', '😂', '😍', '🙏', '👍', '🔥', '✅', '💯', '📦', '🚚', '✈️', '💰', '📞', '📍', '🎉', '❤️'];

const RTC_ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

const RichChatWidget = ({
  isOpen = false,
  onClose,
  recipientId,
  recipientName = 'Contact',
  recipientSubtitle = '',
  productId = null,
  productName = ''
}) => {
  const { user } = useContext(AuthContext);
  const { socket, connected } = useSocket();
  const toast = useToast();

  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);

  // Enregistrement vocal
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);

  // Appel Audio / Vidéo WebRTC
  const [callState, setCallState] = useState('idle'); // 'idle' | 'calling' | 'incoming' | 'active'
  const [callType, setCallType] = useState('audio'); // 'audio' | 'video'
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const messagesEndRef = useRef(null);

  const myUserId = String(user?.id || user?._id || '');

  // Charger ou créer la conversation à l'ouverture
  useEffect(() => {
    if (!isOpen || !user?.token || !recipientId) return;
    let cancelled = false;
    const initChat = async () => {
      try {
        setLoading(true);
        const { data: conv } = await axios.post(
          `${API_URL}/api/chat/conversations`,
          { recipientId, productId: productId || undefined },
          { headers: { Authorization: `Bearer ${user.token}` } }
        );
        if (cancelled) return;
        setConversation(conv);
        const convId = conv._id || conv.id;
        const { data: msgRes } = await axios.get(`${API_URL}/api/chat/conversations/${convId}/messages`, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        if (!cancelled) {
          setMessages(msgRes.messages || []);
        }
      } catch (err) {
        if (!cancelled) toast.error(err.response?.data?.message || 'Impossible d\'ouvrir la discussion');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    initChat();
    return () => { cancelled = true; };
  }, [isOpen, recipientId, productId, user?.token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Listeners Socket.io temps réel (messages + suppression + signalisation WebRTC)
  useEffect(() => {
    if (!socket || !connected || !isOpen) return;
    const convId = conversation?._id || conversation?.id;
    if (convId) socket.emit('joinConversation', convId);

    const onNewMessage = (msg) => {
      if (convId && (msg.conversationId === convId || msg.conversation === convId)) {
        setMessages((prev) => (prev.some((m) => (m._id || m.id) === (msg._id || msg.id)) ? prev : [...prev, msg]));
      }
    };

    const onMessageDeleted = ({ messageId, conversationId }) => {
      if (!convId || conversationId === convId) {
        setMessages((prev) => prev.filter((m) => (m._id || m.id) !== messageId));
      }
    };

    const onCallOffer = ({ fromUserId, callType: type, offer }) => {
      if (String(fromUserId) === String(recipientId)) {
        setCallType(type || 'audio');
        setIncomingOffer(offer);
        setCallState('incoming');
      }
    };

    const onCallAnswer = async ({ answer }) => {
      try {
        if (peerRef.current && answer) {
          await peerRef.current.setRemoteDescription(new RTCSessionDescription(answer));
          setCallState('active');
        }
      } catch (_) {}
    };

    const onIceCandidate = async ({ candidate }) => {
      try {
        if (peerRef.current && candidate) {
          await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch (_) {}
    };

    const onCallEnded = () => {
      cleanupCall(false);
      toast.info('Appel terminé');
    };

    socket.on('newMessage', onNewMessage);
    socket.on('messageDeleted', onMessageDeleted);
    socket.on('call:offer', onCallOffer);
    socket.on('call:answer', onCallAnswer);
    socket.on('call:ice-candidate', onIceCandidate);
    socket.on('call:reject', onCallEnded);
    socket.on('call:end', onCallEnded);

    return () => {
      if (convId) socket.emit('leaveConversation', convId);
      socket.off('newMessage', onNewMessage);
      socket.off('messageDeleted', onMessageDeleted);
      socket.off('call:offer', onCallOffer);
      socket.off('call:answer', onCallAnswer);
      socket.off('call:ice-candidate', onIceCandidate);
      socket.off('call:reject', onCallEnded);
      socket.off('call:end', onCallEnded);
    };
  }, [socket, connected, isOpen, conversation?._id, recipientId]);

  const sendPayload = async (payload) => {
    const convId = conversation?._id || conversation?.id;
    if (!convId || !user?.token) return;
    setSending(true);
    try {
      const { data } = await axios.post(
        `${API_URL}/api/chat/conversations/${convId}/messages`,
        payload,
        { headers: { Authorization: `Bearer ${user.token}` } }
      );
      setMessages((prev) => [...prev, data]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur envoi message');
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e) => {
    e?.preventDefault();
    if (!text.trim() || sending) return;
    const msg = text.trim();
    setText('');
    setShowEmojis(false);
    await sendPayload({ text: msg, type: 'text' });
  };

  const handleDeleteMessage = async (msgId) => {
    try {
      await axios.delete(`${API_URL}/api/chat/messages/${msgId}`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setMessages((prev) => prev.filter((m) => (m._id || m.id) !== msgId));
      toast.success('Votre message a été supprimé');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Vous ne pouvez supprimer que vos propres messages');
    }
  };

  // Enregistrement vocal via MediaRecorder
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordTimerRef.current);
        const dur = recordSeconds;
        setRecordSeconds(0);
        setRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: mimeType || 'audio/webm' });
        if (blob.size < 400) return;

        try {
          setSending(true);
          const fd = new FormData();
          fd.append('file', blob, `voice_${Date.now()}.webm`);
          const { data: up } = await axios.post(`${API_URL}/api/upload/file`, fd, {
            headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
          });
          const audioUrl = up?.fileUrl || up?.url || up?.secure_url;
          if (audioUrl) {
            await sendPayload({
              text: '',
              type: 'audio',
              audioDuration: dur,
              attachment: { url: audioUrl, type: 'audio' }
            });
          }
        } catch (err) {
          toast.error('Échec envoi du message vocal');
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (_) {
      toast.error('Accès au microphone refusé ou non disponible.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // WebRTC : lancer appel audio ou vidéo
  const startCall = async (type) => {
    if (!socket || !recipientId) {
      toast.error('Connexion temps réel non prête.');
      return;
    }
    try {
      setCallType(type);
      setCallState('calling');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video'
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection(RTC_ICE_SERVERS);
      peerRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('call:ice-candidate', { toUserId: recipientId, candidate: e.candidate });
        }
      };
      pc.ontrack = (e) => {
        const [remStream] = e.streams;
        if (type === 'video' && remoteVideoRef.current) remoteVideoRef.current.srcObject = remStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remStream;
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('call:offer', {
        toUserId: recipientId,
        fromUserId: myUserId,
        fromName: user?.fullName || 'Utilisateur',
        conversationId: conversation?._id || conversation?.id,
        callType: type,
        offer
      });
    } catch (err) {
      cleanupCall(false);
      toast.error('Impossible de démarrer l\'appel (vérifiez micro/caméra).');
    }
  };

  const acceptIncomingCall = async () => {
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
          socket.emit('call:ice-candidate', { toUserId: recipientId, candidate: e.candidate });
        }
      };
      pc.ontrack = (e) => {
        const [remStream] = e.streams;
        if (callType === 'video' && remoteVideoRef.current) remoteVideoRef.current.srcObject = remStream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remStream;
      };

      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('call:answer', {
        toUserId: recipientId,
        fromUserId: myUserId,
        conversationId: conversation?._id || conversation?.id,
        answer
      });
      setCallState('active');
    } catch (_) {
      cleanupCall(true);
      toast.error('Erreur lors de l\'acceptation de l\'appel');
    }
  };

  const cleanupCall = (emitEnd = true) => {
    if (emitEnd && socket && recipientId) {
      socket.emit(callState === 'incoming' ? 'call:reject' : 'call:end', {
        toUserId: recipientId,
        conversationId: conversation?._id || conversation?.id
      });
    }
    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setCallState('idle');
    setIncomingOffer(null);
    setIsMuted(false);
    setIsCameraOff(false);
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsMuted(!isMuted);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getVideoTracks().forEach((t) => { t.enabled = !t.enabled; });
    setIsCameraOff(!isCameraOff);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* En-tête */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-orange-600 to-orange-500 text-white flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-sm flex items-center gap-2 truncate">
              <MessageCircle size={17} /> {recipientName}
            </h3>
            <p className="text-[11px] text-orange-100 truncate">
              {recipientSubtitle || (productName ? `Produit : ${productName}` : 'Messagerie directe')}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => startCall('audio')}
              disabled={callState !== 'idle'}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
              title="Appel audio"
            >
              <Phone size={16} />
            </button>
            <button
              type="button"
              onClick={() => startCall('video')}
              disabled={callState !== 'idle'}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
              title="Appel vidéo"
            >
              <Video size={16} />
            </button>
            <button
              type="button"
              onClick={() => { cleanupCall(false); onClose?.(); }}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition"
              title="Fermer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Bannière d'appel audio/vidéo WebRTC */}
        <audio ref={remoteAudioRef} autoPlay className="hidden" />
        {callState !== 'idle' && (
          <div className="bg-slate-900 text-white p-4 space-y-3 border-b border-slate-800">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold flex items-center gap-2">
                {callType === 'video' ? <Video size={15} className="text-emerald-400" /> : <Phone size={15} className="text-emerald-400" />}
                {callState === 'calling' && `Appel ${callType === 'video' ? 'vidéo' : 'audio'} en cours...`}
                {callState === 'incoming' && `Appel ${callType === 'video' ? 'vidéo' : 'audio'} entrant de ${recipientName}`}
                {callState === 'active' && `En communication (${callType})`}
              </span>
            </div>

            {callType === 'video' && (
              <div className="grid grid-cols-2 gap-2">
                <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-32 bg-black rounded-xl object-cover" />
                <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-32 bg-black rounded-xl object-cover" />
              </div>
            )}

            <div className="flex items-center justify-center gap-3">
              {callState === 'incoming' ? (
                <>
                  <button
                    type="button"
                    onClick={acceptIncomingCall}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold flex items-center gap-1"
                  >
                    <Phone size={14} /> Décrocher
                  </button>
                  <button
                    type="button"
                    onClick={() => cleanupCall(true)}
                    className="px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold flex items-center gap-1"
                  >
                    <PhoneOff size={14} /> Refuser
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={toggleMute} className="p-2 rounded-full bg-slate-700 hover:bg-slate-600" title="Micro">
                    {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>
                  {callType === 'video' && (
                    <button type="button" onClick={toggleCamera} className="p-2 rounded-full bg-slate-700 hover:bg-slate-600" title="Caméra">
                      {isCameraOff ? <VideoOff size={16} /> : <Video size={16} />}
                    </button>
                  )}
                  <button type="button" onClick={() => cleanupCall(true)} className="px-4 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-xs font-bold flex items-center gap-1">
                    <PhoneOff size={14} /> Raccrocher
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader className="animate-spin text-orange-500" size={26} />
            </div>
          ) : messages.length === 0 ? (
            <p className="text-center text-xs text-gray-400 py-10">
              Démarrez la conversation avec {recipientName} (texte, vocaux, émojis, appels audio/vidéo).
            </p>
          ) : (
            messages.map((msg) => {
              const senderId = String(msg.sender?._id || msg.sender?.id || msg.sender || '');
              const isMine = senderId === myUserId;
              const msgId = msg._id || msg.id;

              return (
                <div key={msgId} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm relative group ${
                      isMine ? 'bg-orange-500 text-white rounded-br-none' : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none'
                    }`}
                  >
                    {msg.type === 'audio' && msg.attachment?.url ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                          <Volume2 size={13} /> Message vocal {msg.audioDuration ? `(${msg.audioDuration}s)` : ''}
                        </div>
                        <audio controls src={msg.attachment.url} className="w-52 h-8" />
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                    )}
                    <div className={`flex items-center justify-between gap-2 mt-1 text-[10px] ${isMine ? 'text-orange-100' : 'text-gray-400'}`}>
                      <span>{new Date(msg.createdAt || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMessage(msgId)}
                          className="hover:text-red-200 transition-colors"
                          title="Supprimer mon message"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Palette Emojis */}
        {showEmojis && (
          <div className="px-4 py-2 bg-white border-t border-gray-100 flex flex-wrap gap-1.5">
            {EMOJI_LIST.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setText((prev) => prev + em)}
                className="text-lg hover:scale-125 transition-transform p-1"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {/* Zone de saisie */}
        <form onSubmit={handleSendText} className="p-3 bg-white border-t border-gray-200 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmojis(!showEmojis)}
            className="p-2 text-gray-500 hover:text-orange-500 hover:bg-orange-50 rounded-xl transition"
            title="Émojis"
          >
            <Smile size={18} />
          </button>

          {recording ? (
            <button
              type="button"
              onClick={stopRecording}
              className="flex-1 py-2 px-3 bg-red-50 border border-red-300 text-red-700 rounded-xl text-xs font-bold flex items-center justify-center gap-2 animate-pulse"
            >
              <Square size={14} className="fill-red-600" /> Arrêter vocal ({recordSeconds}s)
            </button>
          ) : (
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Écrire un message..."
              className="flex-1 px-3.5 py-2 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-orange-500"
            />
          )}

          {!recording && (
            <button
              type="button"
              onClick={startRecording}
              disabled={sending}
              className="p-2 text-gray-600 hover:text-orange-600 hover:bg-orange-50 rounded-xl transition"
              title="Enregistrer un vocal"
            >
              <Mic size={18} />
            </button>
          )}

          <button
            type="submit"
            disabled={sending || recording || !text.trim()}
            className="px-3.5 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-1"
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </div>
  );
};

export default RichChatWidget;
