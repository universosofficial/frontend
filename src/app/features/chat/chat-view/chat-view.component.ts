import { Component, inject, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ChatService } from '../../../core/services/chat.service';
import { CharacterService } from '../../../core/services/character.service';
import { StreamService } from '../../../core/services/stream.service';
import { MemoryService } from '../../../core/services/memory.service';
import { VoiceService } from '../../../core/services/voice.service';
import { UploadService } from '../../../core/services/upload.service';
import { MemoryDrawerComponent } from '../memory-drawer/memory-drawer.component';
import { PushNotificationService } from '../../../core/services/push-notification.service';
import { Message } from '../../../core/models/character.model';

@Component({
  selector: 'app-chat-view',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MemoryDrawerComponent,
  ],
  templateUrl: './chat-view.component.html',
  styleUrl: './chat-view.component.scss',
})
export class ChatViewComponent implements OnInit, OnDestroy, AfterViewChecked {
  chatService = inject(ChatService);
  characterService = inject(CharacterService);
  streamService = inject(StreamService);
  memoryService = inject(MemoryService);
  voiceService = inject(VoiceService);
  pushService = inject(PushNotificationService);
  uploadService = inject(UploadService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  @ViewChild('messagesContainer') private messagesContainer!: ElementRef;
  @ViewChild('messageInput') private messageInput!: ElementRef<HTMLTextAreaElement>;

  characterId!: number;
  userInput = '';
  errorMessage: string | null = null;
  isStreaming = signal<boolean>(false);
  isMemoryDrawerOpen = signal<boolean>(false);
  isCircuitBreakerActive = signal<boolean>(false);
  crisisSupportActive = signal<boolean>(false);
  crisisHotlineInfo = signal<any>(null);
  lastGroundedInfo = signal<{ count: number; sources: any[] } | null>(null);
  smartFollowUps = signal<string[]>([]);
  savedMessageIds = signal<Set<number>>(new Set());
  isPushPromptDismissed = signal<boolean>(false);

  showMoodPulse = signal<boolean>(false);
  moodOptions = [
    { emoji: '🌪️', label: 'Overwhelmed', prompt: "I'm feeling a bit overwhelmed and my head is spinning with too many things at once right now." },
    { emoji: '⚡', label: 'Dialed In', prompt: "I'm locked in and dialed in today, let's execute." },
    { emoji: '☕', label: 'Reflective', prompt: "I have a calm moment to think and reflect, wanted to bounce something off you." },
    { emoji: '💤', label: 'Drained', prompt: "I've had a really exhausting day and need to unpack before resting." },
  ];
  dilemmaBranches = signal<string[]>([]);

  // Message Edit & Delete State
  editingMessageId = signal<number | null>(null);
  editingMessageContent = '';
  activeMessageMenuId = signal<number | null>(null);
  isSavingEdit = signal<boolean>(false);

  // Companion Header Menu & Delete Modal
  isHeaderMenuOpen = signal<boolean>(false);
  isDeleteConfirmModalOpen = signal<boolean>(false);
  isDeletingCharacter = signal<boolean>(false);
  deleteError = signal<string | null>(null);

  // Feature #4: Dynamic Conversation Posture / Mood Switcher
  activeConversationMode = signal<string>('default');
  isModeMenuOpen = signal<boolean>(false);
  conversationModes = [
    { id: 'default', icon: '✨', label: 'Natural', desc: 'Their standard personality' },
    { id: 'listen', icon: '🫂', label: 'Just Listen', desc: 'Listen with empathy, no advice' },
    { id: 'tough_love', icon: '🔥', label: 'Tough Love', desc: 'Honest, direct feedback' },
    { id: 'brainstorm', icon: '💡', label: 'Brainstorm', desc: 'Ideas, problem solving & planning' },
    { id: 'calm', icon: '🧘', label: 'Ground Me', desc: 'Relaxing, supportive & calming' },
    { id: 'rehearsal', icon: '🎭', label: 'Rehearsal', desc: 'Practice a tough conversation before real life' },
  ];

  // Feature #6: Working Attachment & Quick Emoji Picker
  showEmojiPicker = signal<boolean>(false);
  quickEmojis = ['❤️', '😂', '🙌', '🔥', '🤔', '😢', '🎉', '🙏', '✨', '💪', '🫂', '🎯', '😊', '💡', '🚀', '☕'];
  pendingAttachment = signal<{ name: string; type: 'image' | 'file'; url?: string; textExcerpt?: string } | null>(null);
  isUploadingAttachment = signal<boolean>(false);

  // Figma Chat Feedback Toolbar state
  likedMessageIds = signal<Set<number>>(new Set());
  copiedMessageId = signal<number | null>(null);

  // WhatsApp Voice Note Recording & Playback Signals
  isRecordingVoiceNote = signal<boolean>(false);
  isVoiceNoteSending = signal<boolean>(false);
  recordingDurationSeconds = signal<number>(0);
  recordingTimeFormatted = signal<string>('0:00');
  expandedTranscripts = signal<Set<number>>(new Set());
  private recordingTimerInterval: any = null;

  private shouldScrollToBottom = true;
  private isUserScrolledUp = false;
  private abortController: AbortController | null = null;

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const idParam = params.get('characterId');
      if (idParam) {
        this.characterId = parseInt(idParam, 10);
        this.loadSavedTakeaways();
        this.initChat(this.characterId);
        this.memoryService.getMemories(this.characterId).subscribe();
      }
    });
  }

  ngOnDestroy(): void {
    if (this.abortController) {
      this.abortController.abort();
    }
    if (this.recordingTimerInterval) {
      clearInterval(this.recordingTimerInterval);
      this.recordingTimerInterval = null;
    }
    if (this.isRecordingVoiceNote()) {
      this.voiceService.cancelRecording();
      this.isRecordingVoiceNote.set(false);
    }
    this.stopSpeakingAssistantMessage();
    this.voiceService.stopAudio();
    this.chatService.clearChat();
  }

  ngAfterViewChecked(): void {
    if (this.shouldScrollToBottom && !this.isUserScrolledUp) {
      this.scrollToBottom();
    }
  }

  initChat(characterId: number): void {
    this.errorMessage = null;
    this.shouldScrollToBottom = true;
    this.isUserScrolledUp = false;
    this.chatService.startConversation(characterId).subscribe({
      next: (res) => {
        this.shouldScrollToBottom = true;
        const msgs = this.chatService.messages();
        if (msgs.length > 0) {
          this.updateSmartFollowUps(msgs[msgs.length - 1].content);
        } else {
          this.smartFollowUps.set([]);
        }

        // Refresh sidebar characters so the companion/mind appears in chat list and is marked active
        this.characterService.getCharacters().subscribe();
      },
      error: (err) => {
        this.errorMessage = err.error?.error?.message || 'Failed to start conversation.';
      },
    });
  }

  onScroll(event: Event): void {
    const el = this.messagesContainer?.nativeElement;
    if (el) {
      // If user is more than 100px from the bottom, they have deliberately scrolled up
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      this.isUserScrolledUp = distanceFromBottom > 100;
    }
  }

  getActiveModeObj() {
    return this.conversationModes.find((m) => m.id === this.activeConversationMode()) || this.conversationModes[0];
  }

  selectConversationMode(modeId: string): void {
    this.activeConversationMode.set(modeId);
    this.isModeMenuOpen.set(false);
  }

  insertEmoji(emoji: string): void {
    this.userInput = (this.userInput || '') + emoji;
    this.showEmojiPicker.set(false);
    setTimeout(() => this.messageInput?.nativeElement?.focus(), 20);
  }

  onChatAttachmentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';

    if (file.type.startsWith('image/')) {
      this.isUploadingAttachment.set(true);
      this.uploadService.uploadImage(file).subscribe({
        next: (res) => {
          this.isUploadingAttachment.set(false);
          this.pendingAttachment.set({
            name: file.name,
            type: 'image',
            url: res.url,
          });
        },
        error: () => {
          this.isUploadingAttachment.set(false);
          // Fallback local data URL if upload fails
          const reader = new FileReader();
          reader.onload = () => {
            this.pendingAttachment.set({
              name: file.name,
              type: 'image',
              url: String(reader.result || ''),
            });
          };
          reader.readAsDataURL(file);
        },
      });
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const rawText = String(reader.result || '').slice(0, 1800).trim();
        this.pendingAttachment.set({
          name: file.name,
          type: 'file',
          textExcerpt: rawText || `Attached file: ${file.name}`,
        });
      };
      reader.readAsText(file);
    }
  }

  clearPendingAttachment(): void {
    this.pendingAttachment.set(null);
  }

  extractAttachedImageUrl(content: string): string | null {
    if (!content) return null;
    const match = content.match(/\[Shared Image:\s*([^\]]+)\]/);
    return match ? match[1].trim() : null;
  }

  cleanMessageContent(content: string): string {
    if (!content) return '';
    return content
      .replace(/\[Shared Image:\s*[^\]]+\]\n?/, '')
      .replace(/\[\[BURST\]\]/g, '')
      .trim();
  }

  splitMessageBursts(content: string): string[] {
    if (!content) return [''];
    const cleaned = content.replace(/\[Shared Image:\s*[^\]]+\]\n?/, '').trim();
    if (!cleaned.includes('[[BURST]]')) return [cleaned];
    return cleaned
      .split('[[BURST]]')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  isWaitingForCompanion(): boolean {
    if (!this.isStreaming()) return false;
    const msgs = this.chatService.messages();
    if (msgs.length === 0) return true;
    const last = msgs[msgs.length - 1];
    return last.sender_type === 'user' || (last.sender_type === 'assistant' && (!last.content || last.content.trim() === ''));
  }

  formatMessageHtml(content: string): string {
    if (!content) return '';
    let text = this.cleanMessageContent(content);
    // Escape HTML entities for XSS safety
    text = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    // Convert Markdown bold **text** to <strong>text</strong>
    text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Convert Markdown italic *text* to <em>text</em>
    text = text.replace(/(?<!\*)\*([^*]+?)\*(?!\*)/g, '<em>$1</em>');
    // Convert Markdown code `code` to <code>code</code>
    text = text.replace(/`([^`]+)`/g, '<code class="wa-inline-code">$1</code>');
    // Convert Dilemma and Choice tokens: [Path A: ...], [Option 1: ...] into styled path chips
    text = text.replace(/\[(?:Path|Option)\s*([A-Za-z0-9]):\s*([^\]]+)\]/gi, (_match, letter, label) => {
      return `<span class="wa-paved-path-chip"><span class="path-badge">Path ${letter.toUpperCase()}</span> ${label.trim()}</span>`;
    });
    return text;
  }

  async sendMessage(): Promise<void> {
    const rawText = this.userInput.trim();
    const att = this.pendingAttachment();
    if ((!rawText && !att) || this.isStreaming() || this.chatService.isLoadingMessages()) {
      return;
    }

    const conversation = this.chatService.activeConversation();
    if (!conversation) {
      return;
    }

    let content = rawText;
    if (att) {
      if (att.type === 'image' && att.url) {
        content = `[Shared Image: ${att.url}]\n${rawText || 'Shared a photo with you.'}`;
      } else if (att.type === 'file') {
        content = `📄 [Attached Note "${att.name}"]:\n"${att.textExcerpt}"\n\n${rawText || 'Please review this note and share your thoughts.'}`;
      }
    }

    this.userInput = '';
    this.pendingAttachment.set(null);
    this.showEmojiPicker.set(false);
    this.showMoodPulse.set(false);
    this.errorMessage = null;
    this.isStreaming.set(true);
    this.shouldScrollToBottom = true;
    this.isUserScrolledUp = false;

    // Reset textarea height
    if (this.messageInput?.nativeElement) {
      this.messageInput.nativeElement.style.height = 'auto';
    }

    // 1. Optimistically append user message to messages list
    const tempUserMessage: Message = {
      id: Date.now(),
      conversation_id: conversation.id,
      sender_type: 'user',
      content,
      token_count: Math.ceil(content.length / 4),
      created_at: new Date().toISOString(),
    };

    // 2. Prepare streaming placeholder assistant message
    const tempAssistantId = Date.now() + 1;
    const streamingAssistantMessage: Message = {
      id: tempAssistantId,
      conversation_id: conversation.id,
      sender_type: 'assistant',
      content: '',
      token_count: 0,
      created_at: new Date().toISOString(),
    };

    this.chatService.messages.update((prev) => [
      ...prev,
      tempUserMessage,
      streamingAssistantMessage,
    ]);
    this.chatService.updateLastMessage(this.characterId, content, 'user');

    this.abortController = new AbortController();

    // 3. Connect to SSE stream (including activeConversationMode)
    await this.streamService.streamChat({
      conversationId: conversation.id,
      characterId: this.characterId,
      content,
      conversationMode: this.activeConversationMode(),
      signal: this.abortController.signal,
      onChunk: (chunk: string) => {
        this.chatService.messages.update((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m
          )
        );
        this.shouldScrollToBottom = true;
      },
      onDone: (result: any) => {
        this.isStreaming.set(false);
        this.abortController = null;
        if (result.crisisDetected) {
          this.crisisSupportActive.set(true);
          if (result.crisisHotline) {
            this.crisisHotlineInfo.set(result.crisisHotline);
          }
        }
        if (result.groundedChunksCount !== undefined) {
          this.lastGroundedInfo.set({
            count: result.groundedChunksCount,
            sources: result.groundedSources || [],
          });
        }
        if (result.sportsIntel) {
          if (result.sportsIntel.circuitBreakerActive !== undefined) {
            this.isCircuitBreakerActive.set(Boolean(result.sportsIntel.circuitBreakerActive));
          } else if (result.sportsIntel.tiltWarning?.circuitBreakerActive !== undefined) {
            this.isCircuitBreakerActive.set(Boolean(result.sportsIntel.tiltWarning.circuitBreakerActive));
          }
        }
        if (result.assistantMessage) {
          const finalMsg: Message = { ...result.assistantMessage };
          if (result.sportsIntel && !finalMsg.sports_intel) {
            finalMsg.sports_intel = result.sportsIntel;
          }
          this.chatService.messages.update((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? finalMsg : m
            )
          );
          this.chatService.updateLastMessage(this.characterId, finalMsg.content || '', 'assistant');
          this.updateSmartFollowUps(finalMsg.content || '');
        } else {
          const latest = this.chatService.messages().find((m) => m.id === tempAssistantId);
          if (latest?.content) {
            this.chatService.updateLastMessage(this.characterId, latest.content, 'assistant');
          }
          this.updateSmartFollowUps(latest?.content || '');
        }
        // Refresh memories and sidebar chat order in background
        this.memoryService.getMemories(this.characterId).subscribe();
        this.characterService.getCharacters().subscribe();
        this.shouldScrollToBottom = true;
      },
      onError: (err: any) => {
        this.isStreaming.set(false);
        this.abortController = null;
        this.errorMessage = err.message || 'Stream connection failed.';
        // If nothing was streamed, remove the empty assistant placeholder
        this.chatService.messages.update((prev) =>
          prev.filter((m) => m.id !== tempAssistantId || m.content.length > 0)
        );
      },
    });
  }

  dismissCrisisSupport(): void {
    this.crisisSupportActive.set(false);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  onInputResize(): void {
    if (this.messageInput?.nativeElement) {
      const el = this.messageInput.nativeElement;
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 120) + 'px';
    }
  }

  onSelectQuickPrompt(promptText: string): void {
    if (this.isStreaming() || this.chatService.isLoadingMessages()) return;
    this.userInput = promptText;
    this.sendMessage();
  }

  private getPinnedKey(): string {
    return `lumina_pinned_takeaways_char_${this.characterId}`;
  }

  loadSavedTakeaways(): void {
    try {
      const raw = localStorage.getItem(this.getPinnedKey());
      if (raw) {
        const items: Array<{ id: number; content: string; saved_at: string }> = JSON.parse(raw);
        this.savedMessageIds.set(new Set(items.map((i) => i.id)));
      } else {
        this.savedMessageIds.set(new Set());
      }
    } catch (_) {
      this.savedMessageIds.set(new Set());
    }
  }

  isMessageSaved(messageId: number): boolean {
    return this.savedMessageIds().has(messageId);
  }

  toggleSaveMessageTakeaway(msg: Message): void {
    if (!msg.content) return;
    try {
      const raw = localStorage.getItem(this.getPinnedKey());
      let items: Array<{ id: number; content: string; saved_at: string }> = raw ? JSON.parse(raw) : [];
      if (items.some((i) => i.id === msg.id)) {
        items = items.filter((i) => i.id !== msg.id);
      } else {
        items = [{ id: msg.id, content: msg.content, saved_at: new Date().toISOString() }, ...items];
      }
      localStorage.setItem(this.getPinnedKey(), JSON.stringify(items));
      this.savedMessageIds.set(new Set(items.map((i) => i.id)));
    } catch (_) {}
  }





  selectMoodPulse(promptText: string): void {
    this.showMoodPulse.set(false);
    this.onSelectQuickPrompt(promptText);
  }

  dismissMoodPulse(): void {
    this.showMoodPulse.set(false);
  }

  updateSmartFollowUps(lastReply: string): void {
    const text = lastReply || '';
    const lower = text.toLowerCase();

    // 1. Check for Dilemma Branches ([Path A: ...], Path A:, Option 1:, etc.)
    const branchRegex = /\[?(?:Path|Option)\s*([A-Za-z0-9]):\s*([^\]\n\r]+)\]?/gi;
    const branches: string[] = [];
    let match;
    while ((match = branchRegex.exec(text)) !== null) {
      const cleanBranch = `Path ${match[1].toUpperCase()}: ${match[2].trim()}`;
      if (!branches.includes(cleanBranch)) {
        branches.push(cleanBranch);
      }
    }

    // Also detect numbered options "1) ... 2) ..."
    if (branches.length === 0) {
      const numMatch = text.match(/(?:^|\n)\s*([12])[\.\)]\s*([^\n\r\.\?]{8,60})/g);
      if (numMatch && numMatch.length >= 2) {
        numMatch.slice(0, 2).forEach((m, idx) => {
          const cleaned = m.replace(/^[12\.\)\s]+/, '').trim();
          branches.push(`Option ${idx + 1}: ${cleaned}`);
        });
      }
    }

    this.dilemmaBranches.set(branches.slice(0, 3));

    // 2. Generate Contextual Prompts
    const prompts: string[] = [];
    if (lower.includes('fear') || lower.includes('hesitat') || lower.includes('worry') || lower.includes('stress')) {
      prompts.push('Tell me the raw truth');
      prompts.push('What is the worst-case scenario?');
      prompts.push('Help me calm my mind first');
    } else if (lower.includes('decid') || lower.includes('choice') || lower.includes('option') || branches.length > 0) {
      prompts.push('What would you do in my shoes?');
      prompts.push('What is one thing I might be overlooking?');
      prompts.push('Let\'s lock this in and execute');
    } else if (lower.includes('goal') || lower.includes('plan') || lower.includes('focus')) {
      prompts.push('Break this down into 3 small steps');
      prompts.push('What usually holds people back here?');
      prompts.push('Hold me accountable on this tomorrow');
    } else {
      prompts.push('Tell me more about what you mean');
      prompts.push('Give me a practical example');
      prompts.push('What\'s the next best move?');
    }
    this.smartFollowUps.set(prompts.slice(0, 3));
  }

  toggleMemoryDrawer(): void {
    this.isMemoryDrawerOpen.update((v) => !v);
  }

  async enablePushFromPrompt(): Promise<void> {
    const success = await this.pushService.requestPermissionAndSubscribe();
    if (success) {
      this.isPushPromptDismissed.set(true);
    }
  }

  // ========================================================
  // WHATSAPP VOICE NOTE RECORDING & PLAYBACK CONTROLLERS
  // ========================================================

  async startVoiceNoteRecording(): Promise<void> {
    if (this.isStreaming() || this.chatService.isLoadingMessages()) return;

    try {
      this.errorMessage = null;
      await this.voiceService.startRecording();
      this.isRecordingVoiceNote.set(true);
      this.recordingDurationSeconds.set(0);
      this.recordingTimeFormatted.set('0:00');

      this.recordingTimerInterval = setInterval(() => {
        const sec = this.recordingDurationSeconds() + 1;
        this.recordingDurationSeconds.set(sec);
        const mins = Math.floor(sec / 60);
        const remSec = sec % 60;
        this.recordingTimeFormatted.set(`${mins}:${remSec < 10 ? '0' : ''}${remSec}`);
      }, 1000);
    } catch (err: any) {
      this.errorMessage = err.message || 'Microphone access is required to record voice notes.';
    }
  }

  cancelVoiceNoteRecording(): void {
    if (this.recordingTimerInterval) {
      clearInterval(this.recordingTimerInterval);
      this.recordingTimerInterval = null;
    }
    this.voiceService.cancelRecording();
    this.isRecordingVoiceNote.set(false);
    this.recordingDurationSeconds.set(0);
    this.recordingTimeFormatted.set('0:00');
  }

  async sendVoiceNote(): Promise<void> {
    if (!this.isRecordingVoiceNote()) return;

    if (this.recordingTimerInterval) {
      clearInterval(this.recordingTimerInterval);
      this.recordingTimerInterval = null;
    }

    const durationSec = Math.max(1, this.recordingDurationSeconds());
    this.isRecordingVoiceNote.set(false);

    const conversation = this.chatService.activeConversation();
    if (!conversation) {
      this.voiceService.cancelRecording();
      return;
    }

    this.isVoiceNoteSending.set(true);

    try {
      const audioBlob = await this.voiceService.stopRecording();
      if (!audioBlob || audioBlob.size === 0) {
        this.isVoiceNoteSending.set(false);
        return;
      }

      // Temporary optimistic user voice note
      const tempUserMessageId = Date.now();
      const optimisticAudioUrl = URL.createObjectURL(audioBlob);
      const tempUserMsg: Message = {
        id: tempUserMessageId,
        conversation_id: conversation.id,
        sender_type: 'user',
        content: '🎤 Voice message',
        message_type: 'voice',
        audio_url: optimisticAudioUrl,
        duration_seconds: durationSec,
        token_count: 0,
        created_at: new Date().toISOString(),
      };

      this.chatService.messages.update((prev) => [...prev, tempUserMsg]);
      this.shouldScrollToBottom = true;

      this.voiceService.sendVoiceTurn({
        audioBlob,
        characterId: this.characterId,
        conversationId: conversation.id,
      }).subscribe({
        next: (res) => {
          this.isVoiceNoteSending.set(false);

          // Update user message with persisted response data
          if (res.userMessage) {
            this.chatService.messages.update((prev) =>
              prev.map((m) => m.id === tempUserMessageId ? res.userMessage : m)
            );
          }

          // Append assistant voice response
          if (res.assistantMessage) {
            this.chatService.messages.update((prev) => [...prev, res.assistantMessage]);

            // Auto-play assistant's response voice note
            const assistantAudio = res.assistantMessage.audio_url || res.audioUrl || res.audioBase64;
            if (assistantAudio) {
              setTimeout(() => {
                this.voiceService.togglePlayPauseMessage(res.assistantMessage.id, assistantAudio);
              }, 200);
            }
          }
          this.shouldScrollToBottom = true;
          // Refresh memories and sidebar chat order in background
          this.memoryService.getMemories(this.characterId).subscribe();
          this.characterService.getCharacters().subscribe();
        },
        error: (err) => {
          this.isVoiceNoteSending.set(false);
          this.errorMessage = err.error?.error?.message || err.message || 'Failed to process voice note.';
        }
      });
    } catch (err: any) {
      this.isVoiceNoteSending.set(false);
      this.errorMessage = err.message || 'Failed to capture voice note.';
    }
  }

  togglePlayVoiceNote(msg: Message): void {
    const audioSource = msg.audio_url || msg.content;
    if (!audioSource) return;
    this.voiceService.togglePlayPauseMessage(msg.id, audioSource);
  }

  onSeekVoiceNote(event: MouseEvent, msg: Message): void {
    const target = event.currentTarget as HTMLElement;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const percent = Math.max(0, Math.min(100, (clickX / rect.width) * 100));

    if (this.voiceService.currentPlayingMessageId() === msg.id) {
      this.voiceService.seekMessageAudio(percent);
    } else {
      const audioSource = msg.audio_url || msg.content;
      if (audioSource) {
        this.voiceService.togglePlayPauseMessage(msg.id, audioSource).then(() => {
          this.voiceService.seekMessageAudio(percent);
        });
      }
    }
  }

  toggleTranscript(messageId: number): void {
    this.expandedTranscripts.update((set) => {
      const next = new Set(set);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  }

  formatSeconds(seconds: number): string {
    if (!seconds || isNaN(seconds)) return '0:00';
    const s = Math.round(seconds);
    const mins = Math.floor(s / 60);
    const remSec = s % 60;
    return `${mins}:${remSec < 10 ? '0' : ''}${remSec}`;
  }

  getWaveformBars(messageId: number): Array<{ height: number }> {
    const bars: Array<{ height: number }> = [];
    const count = 28;
    let seed = Math.abs(messageId || 42);
    for (let i = 0; i < count; i++) {
      seed = (seed * 9301 + 49297) % 233280;
      const rnd = seed / 233280;
      const height = Math.floor(6 + rnd * 22);
      bars.push({ height });
    }
    return bars;
  }

  // On-demand assistant message voice reading (TTS with Web Speech API fallback)
  speakingMessageId = signal<number | null>(null);

  isSpeakingMessage(messageId: number): boolean {
    return this.speakingMessageId() === messageId;
  }

  async speakAssistantMessage(msg: Message, event?: MouseEvent): Promise<void> {
    if (event) event.stopPropagation();
    if (!msg || !msg.content) return;

    if (this.speakingMessageId() === msg.id) {
      this.stopSpeakingAssistantMessage();
      return;
    }

    this.stopSpeakingAssistantMessage();
    this.speakingMessageId.set(msg.id);

    // Prepare clean plain text: strip markdown code blocks, URLs, and formatting tags
    const plainText = this.cleanMessageContent(msg.content)
      .replace(/\[Shared Image:[^\]]+\]/gi, '')
      .replace(/\[(?:Path|Option)\s*([A-Za-z0-9]):\s*([^\]]+)\]/gi, '$2')
      .replace(/[*_#`~>]/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .trim();

    if (!plainText) {
      this.speakingMessageId.set(null);
      return;
    }

    const char = this.chatService.activeCharacter();
    const voiceId = char?.voice_id || 'v_en_companion_aura';
    const voiceSampleUrl = char?.voice_sample_url || null;
    const voiceSettings = char?.voice_settings || null;

    try {
      this.voiceService.previewVoice(plainText, voiceId, voiceSampleUrl, voiceSettings).subscribe({
        next: (res) => {
          if (res?.audioBase64) {
            this.voiceService.playAudio(res.audioBase64, voiceId).then(() => {
              if (this.speakingMessageId() === msg.id) {
                this.speakingMessageId.set(null);
              }
            }).catch(() => {
              this.fallbackSpeechSynthesis(plainText, msg.id);
            });
          } else {
            this.fallbackSpeechSynthesis(plainText, msg.id);
          }
        },
        error: () => {
          this.fallbackSpeechSynthesis(plainText, msg.id);
        }
      });
    } catch (_) {
      this.fallbackSpeechSynthesis(plainText, msg.id);
    }
  }

  private fallbackSpeechSynthesis(plainText: string, messageId: number): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(plainText);
        utterance.rate = 1.0;
        utterance.onend = () => {
          if (this.speakingMessageId() === messageId) {
            this.speakingMessageId.set(null);
          }
        };
        utterance.onerror = () => {
          if (this.speakingMessageId() === messageId) {
            this.speakingMessageId.set(null);
          }
        };
        window.speechSynthesis.speak(utterance);
        return;
      } catch (_) {}
    }
    this.speakingMessageId.set(null);
  }

  stopSpeakingAssistantMessage(): void {
    this.speakingMessageId.set(null);
    try {
      this.voiceService.stopAudio();
    } catch (_) {}
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  rehearseFromMessage(msg: Message, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.activeMessageMenuId.set(null);
    this.activeConversationMode.set('rehearsal');
    this.userInput = `What if I responded like this instead: "`;
    setTimeout(() => {
      if (this.messageInput?.nativeElement) {
        this.messageInput.nativeElement.focus();
        this.messageInput.nativeElement.setSelectionRange(this.userInput.length, this.userInput.length);
      }
    }, 50);
  }

  // Long-press and context menu for Apple-style message options
  private longPressTimer: any = null;
  public isLongPressTriggered = false;

  onMessagePointerDown(msg: Message, event: Event): void {
    this.isLongPressTriggered = false;
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
    }
    this.longPressTimer = setTimeout(() => {
      this.isLongPressTriggered = true;
      this.activeMessageMenuId.set(msg.id);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate(35); } catch (_) {}
      }
    }, 450);
  }

  onMessagePointerUp(msg: Message, event: Event): void {
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  onMessageContextMenu(msg: Message, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.activeMessageMenuId.set(msg.id);
  }

  toggleMessageMenu(messageId: number, event: MouseEvent): void {
    event.stopPropagation();
    if (this.activeMessageMenuId() === messageId) {
      this.activeMessageMenuId.set(null);
    } else {
      this.activeMessageMenuId.set(messageId);
    }
  }

  closeMessageMenu(): void {
    if (this.activeMessageMenuId() !== null) {
      this.activeMessageMenuId.set(null);
    }
  }

  startEditingMessage(msg: Message, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.activeMessageMenuId.set(null);
    this.editingMessageId.set(msg.id);
    this.editingMessageContent = msg.content;
  }

  cancelEditingMessage(): void {
    this.editingMessageId.set(null);
    this.editingMessageContent = '';
  }

  saveEditedMessage(messageId: number): void {
    const trimmed = this.editingMessageContent.trim();
    if (!trimmed) return;

    this.isSavingEdit.set(true);
    this.chatService.editMessage(messageId, trimmed).subscribe({
      next: () => {
        this.isSavingEdit.set(false);
        this.editingMessageId.set(null);
        this.editingMessageContent = '';
      },
      error: (err) => {
        this.isSavingEdit.set(false);
        this.errorMessage = err.error?.message || err.message || 'Failed to update message.';
      },
    });
  }

  onEditKeyDown(event: KeyboardEvent, messageId: number): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.saveEditedMessage(messageId);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelEditingMessage();
    }
  }

  deleteMessage(msg: Message, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.activeMessageMenuId.set(null);

    const isUser = msg.sender_type === 'user';
    const confirmText = isUser ? 'Delete your message?' : 'Delete this message?';

    if (confirm(confirmText)) {
      this.chatService.deleteMessage(msg.id).subscribe({
        next: () => {
          if (this.editingMessageId() === msg.id) {
            this.cancelEditingMessage();
          }
        },
        error: (err) => {
          this.errorMessage = err.error?.message || err.message || 'Failed to delete message.';
        },
      });
    }
  }

  copyMessageText(content: string, event?: MouseEvent): void {
    if (event) event.stopPropagation();
    this.activeMessageMenuId.set(null);
    try {
      navigator.clipboard.writeText(content);
    } catch (_) {}
  }

  setCopied(msgId: number): void {
    this.copiedMessageId.set(msgId);
    setTimeout(() => {
      if (this.copiedMessageId() === msgId) {
        this.copiedMessageId.set(null);
      }
    }, 2000);
  }

  toggleThumbsUp(msgId: number): void {
    const cur = new Set(this.likedMessageIds());
    if (cur.has(msgId)) {
      cur.delete(msgId);
    } else {
      cur.add(msgId);
    }
    this.likedMessageIds.set(cur);
  }

  regenerateLastResponse(msg?: Message): void {
    if (this.isStreaming() || this.chatService.isLoadingMessages()) return;
    const msgs = this.chatService.messages();
    if (!msgs || msgs.length === 0) return;
    let targetPrompt = '';
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].sender_type === 'user') {
        targetPrompt = this.cleanMessageContent(msgs[i].content);
        break;
      }
    }
    if (targetPrompt) {
      this.userInput = targetPrompt;
      this.sendMessage();
    } else {
      this.userInput = 'Please provide another perspective or expand further on this.';
      this.sendMessage();
    }
  }

  toggleHeaderMenu(event?: Event): void {
    if (event) event.stopPropagation();
    this.isHeaderMenuOpen.set(!this.isHeaderMenuOpen());
  }

  closeAllMenus(): void {
    this.closeMessageMenu();
    if (this.isHeaderMenuOpen()) {
      this.isHeaderMenuOpen.set(false);
    }
  }

  onEditCharacter(characterId: number): void {
    this.isHeaderMenuOpen.set(false);
    this.router.navigate(['/dashboard/characters', characterId, 'edit']);
  }

  openMemoriesFromMenu(): void {
    this.isHeaderMenuOpen.set(false);
    this.toggleMemoryDrawer();
  }

  openDeleteConfirmModal(): void {
    this.isHeaderMenuOpen.set(false);
    this.deleteError.set(null);
    this.isDeleteConfirmModalOpen.set(true);
  }

  closeDeleteConfirmModal(): void {
    this.isDeleteConfirmModalOpen.set(false);
    this.deleteError.set(null);
  }

  executeDeleteCharacter(): void {
    const char = this.chatService.activeCharacter();
    if (!char || char.is_system) return;

    this.isDeletingCharacter.set(true);
    this.deleteError.set(null);

    this.characterService.deleteCharacter(char.id).subscribe({
      next: () => {
        this.isDeletingCharacter.set(false);
        this.closeDeleteConfirmModal();
        this.router.navigate(['/dashboard/characters']);
      },
      error: (err) => {
        this.isDeletingCharacter.set(false);
        this.deleteError.set(err.error?.message || err.message || 'Failed to delete companion.');
      },
    });
  }

  private scrollToBottom(): void {
    try {
      if (this.messagesContainer) {
        this.messagesContainer.nativeElement.scrollTop = this.messagesContainer.nativeElement.scrollHeight;
        this.shouldScrollToBottom = false;
      }
    } catch {}
  }
}
