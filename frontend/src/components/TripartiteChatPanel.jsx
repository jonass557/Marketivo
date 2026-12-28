import React, { useState, useContext, useRef, useEffect } from 'react';
import {
  MessageCircle, Send, Smile, Mic, Square, Phone, Video,
  Trash2, Paperclip, Loader, Volume2
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { CHAT_EMOJI_LIST, resolveChatMediaUrl } from './RichChatWidget';

const ROLE_BADGES = {
  BUYER: 'bg-blue-100 text-blue-800',
  VENDOR: 'bg-emerald-100 text-emerald-800',
  FORWARDER: 'bg-purple-100 text-purple-800',
  ADMIN: 'bg-red-100 text-red-800'
};

const TripartiteChatPanel = ({ shipment, onRefresh, heightClass = 'h-[620px]' }) => {
  const { user } = useContext(AuthContext);
  const { startCall, callState } = useSocket();
  const toast = useToast();

  const [messages, setMessages] = useState(shipment?.threePartyMessages || []);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const recordSecondsRef = useRef(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const endRef = useRef(null);

  const myUserId = String(user?.id || user?._id || '');

  useEffect(() => {
    setMessages(shipment?.threePartyMessages || []);
  }, [shipment?._id, shipment?.threePartyMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Contacts disponibles dans le dossier pour appels Audio / Vidéo directs
  const callTargets = [];
  const buyerId = shipment?.buyer?._id || shipment?.buyer;
  const vendorUserId = shipment?.vendor?.user?._id || shipment?.vendor?.user;
  const forwarderUserId = shipment?.forwarder?.user?._id || shipment?.forwarder?.user;

  if (buyerId && String(buyerId) !== myUserId) {
    callTargets.push({ id: String(buyerId), label: 'Acheteur', name: shipment?.buyer?.fullName || 'Acheteur' });
  }
  if (vendorUserId && String(vendorUserId) !== myUserId) {
    callTargets.push({ id: String(vendorUserId), label: 'Vendeur', name: shipment?.vendor?.shopName || 'Vendeur' });
  }
  if (forwarderUserId && String(forwarderUserId) !== myUserId) {
    callTargets.push({ id: String(forwarderUserId), label: 'Transitaire', name: shipment?.forwarder?.companyName || 'Transitaire' });
  }

  const [selectedCallTarget, setSelectedCallTarget] = useState('');
  const activeTarget = callTargets.find((t) => t.id === selectedCallTarget) || callTargets[0] || null;

  const postMessage = async (payload) => {
    if (!shipment?._id || !user?.token) return;
    try {
      setSending(true);
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/messages`, payload, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (data?.message) {
        setMessages((prev) => [...prev, data.message]);
      }
      onRefresh?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'envoi du message');
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e) => {
    e?.preventDefault();
    if (!text.trim() || sending) return;
    const content = text.trim();
    setText('');
    setShowEmojis(false);
    await postMessage({ text: content, type: 'text' });
  };

  const handleDeleteForMe = async (msgId) => {
    if (!shipment?._id || !msgId || !user?.token) return;
    try {
      await axios.delete(`${API_URL}/api/shipments/${shipment._id}/messages/${msgId}`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setMessages((prev) => prev.filter((m) => String(m._id) !== String(msgId)));
      toast.success('Message supprimé uniquement pour vous');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de supprimer ce message');
    }
  };

  const handleAttachFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.token) return;
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append('file', file);
      const { data: up } = await axios.post(`${API_URL}/api/upload/file`, fd, {
        headers: { Authorization: `Bearer ${user.token}` },
        timeout: 0
      });
      const fileUrl = up?.fileUrl || up?.url || up?.secure_url;
      if (fileUrl) {
        await postMessage({
          text: file.name,
          type: file.type.startsWith('image/') ? 'image' : 'file',
          attachments: [fileUrl]
        });
      }
    } catch (_) {
      toast.error('Échec d\'envoi de la pièce jointe');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Microphone / vocal non supporté sur ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordSecondsRef.current = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordTimerRef.current);
        const dur = Math.max(1, recordSecondsRef.current);
        recordSecondsRef.current = 0;
        setRecordSeconds(0);
        setRecording(false);

        const finalType = mimeType || 'audio/webm';
        const ext = finalType.includes('mp4') ? 'm4a' : (finalType.includes('ogg') ? 'ogg' : 'webm');
        const blob = new Blob(audioChunksRef.current, { type: finalType });
        if (blob.size < 200) return;

        try {
          setSending(true);
          const fd = new FormData();
          fd.append('file', blob, `voice_ship_${Date.now()}.${ext}`);
          const { data: up } = await axios.post(`${API_URL}/api/upload/file`, fd, {
            headers: { Authorization: `Bearer ${user.token}` },
            timeout: 0
          });
          const audioUrl = up?.fileUrl || up?.url || up?.secure_url;
          if (audioUrl) {
            await postMessage({ text: '', type: 'audio', audioUrl, audioDuration: dur });
          }
        } catch (_) {
          toast.error('Échec d\'envoi du message vocal');
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch (_) {
      toast.error('Accès microphone refusé ou indisponible.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const triggerCall = async (type) => {
    if (!activeTarget) {
      toast.error('Aucun destinataire disponible dans ce dossier pour un appel.');
      return;
    }
    try {
      await startCall({
        toUserId: activeTarget.id,
        toName: `${activeTarget.name} (${activeTarget.label})`,
        type
      });
    } catch (err) {
      toast.error(err.message || 'Impossible de lancer l\'appel');
    }
  };

  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden flex flex-col ${heightClass}`}>
      {/* Header */}
      <div className="p-3.5 border-b border-gray-100 bg-gradient-to-r from-indigo-600 to-blue-600 text-white space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-sm flex items-center gap-1.5 truncate">
              <MessageCircle className="w-4 h-4 flex-shrink-0" />
              Messagerie Tripartite
            </h3>
            <p className="text-[11px] text-blue-100 truncate">
              Acheteur • Vendeur • Transitaire ({shipment?.folderNumber || ''})
            </p>
          </div>
          {callTargets.length > 0 && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => triggerCall('audio')}
                disabled={callState !== 'idle'}
                className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
                title={`Appel audio : ${activeTarget?.label}`}
              >
                <Phone size={15} />
              </button>
              <button
                type="button"
                onClick={() => triggerCall('video')}
                disabled={callState !== 'idle'}
                className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
                title={`Appel vidéo : ${activeTarget?.label}`}
              >
                <Video size={15} />
              </button>
            </div>
          )}
        </div>
        {callTargets.length > 1 && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-blue-100">Appeler :</span>
            {callTargets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedCallTarget(t.id)}
                className={`px-2 py-0.5 rounded-full font-bold transition ${
                  activeTarget?.id === t.id ? 'bg-white text-indigo-700' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 p-3.5 overflow-y-auto space-y-3 bg-gray-50/70">
        {messages.length === 0 ? (
          <div className="text-center py-10 text-gray-400 text-xs">
            Échangez ici entre Acheteur, Vendeur et Transitaire (textes, émojis, vocaux, fichiers et appels audio/vidéo).
          </div>
        ) : (
          messages.map((msg, idx) => {
            const senderId = String(msg.sender?._id || msg.sender || '');
            const isMe = senderId === myUserId;
            const audioSrc = resolveChatMediaUrl(msg.audioUrl);

            return (
              <div key={msg._id || idx} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-1.5 mb-1 text-[10px] text-gray-400">
                  <span className="font-semibold text-gray-700">{msg.senderName}</span>
                  <span className={`px-1.5 py-0.5 rounded font-bold ${ROLE_BADGES[msg.senderRole] || 'bg-gray-100'}`}>
                    {msg.senderRole}
                  </span>
                </div>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs shadow-sm ${
                  isMe ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-white border border-gray-200 text-gray-800 rounded-bl-none'
                }`}>
                  {msg.type === 'audio' && audioSrc ? (
                    <div className="space-y-1">
                      <span className="flex items-center gap-1 font-semibold">
                        <Volume2 size={13} /> Vocal {msg.audioDuration ? `(${msg.audioDuration}s)` : ''}
                      </span>
                      <audio controls src={audioSrc} className="h-8 max-w-[210px]" />
                    </div>
                  ) : (
                    <>
                      {msg.text && <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>}
                      {(msg.attachments || []).map((att, ai) => {
                        const attUrl = resolveChatMediaUrl(att);
                        return (
                          <a key={ai} href={attUrl} target="_blank" rel="noopener noreferrer" className="underline block mt-1 text-[11px] font-semibold">
                            📎 Voir pièce jointe
                          </a>
                        );
                      })}
                    </>
                  )}
                  <div className={`flex items-center justify-between gap-3 mt-1 text-[10px] ${isMe ? 'text-indigo-100' : 'text-gray-400'}`}>
                    <span>{msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                    {msg._id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteForMe(msg._id)}
                        className={`inline-flex items-center gap-0.5 px-1 rounded ${isMe ? 'hover:bg-white/20 text-white/90' : 'hover:bg-red-50 text-gray-400 hover:text-red-600'}`}
                        title="Supprimer uniquement pour moi"
                      >
                        <Trash2 size={11} />
                        <span className="text-[9px]">Pour moi</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Emojis */}
      {showEmojis && (
        <div className="px-3 py-2 bg-white border-t border-gray-100 flex flex-wrap gap-1">
          {CHAT_EMOJI_LIST.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setText((prev) => `${prev}${em}`)}
              className="w-7 h-7 rounded-lg hover:bg-indigo-50 text-base flex items-center justify-center"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Saisie */}
      <form onSubmit={handleSendText} className="p-2.5 border-t border-gray-200 bg-white flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowEmojis((p) => !p)}
          className={`p-2 rounded-xl ${showEmojis ? 'bg-indigo-100 text-indigo-600' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Émojis"
        >
          <Smile size={16} />
        </button>

        <label className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 cursor-pointer" title="Pièce jointe">
          {uploading ? <Loader size={16} className="animate-spin text-indigo-600" /> : <Paperclip size={16} />}
          <input type="file" className="hidden" onChange={handleAttachFile} disabled={uploading || sending} />
        </label>

        {recording ? (
          <div className="flex-1 flex items-center justify-between px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-bold">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" /> {recordSeconds}s
            </span>
            <button type="button" onClick={stopRecording} className="px-2 py-1 bg-red-600 text-white rounded-lg text-[11px] flex items-center gap-1">
              <Square size={10} /> Envoyer
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={startRecording}
              disabled={sending}
              className="p-2 rounded-xl text-gray-500 hover:bg-red-50 hover:text-red-600"
              title="Message vocal"
            >
              <Mic size={16} />
            </button>
            <input
              type="text"
              placeholder="Message tripartite..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="flex-1 py-2 px-3 bg-gray-100 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl disabled:opacity-50"
            >
              {sending ? <Loader size={15} className="animate-spin" /> : <Send size={15} />}
            </button>
          </>
        )}
      </form>
    </div>
  );
};

export default TripartiteChatPanel;
