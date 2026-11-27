import { of, catchError } from 'rxjs';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { Character, CreateCharacterDto } from '../models/character.model';
import { ApiResponse } from '../models/user.model';
import { API_BASE_URL } from '../constants/api.constants';

@Injectable({
  providedIn: 'root',
})
export class CharacterService {
    private getFallbackCharacters(): Character[] {
    return [
      {
        id: 1,
        user_id: 1,
        name: 'Arthur (Father Figure)',
        relationship_type: 'father',
        avatar_url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=256&h=256&fit=crop&crop=faces&auto=format&q=80',
        gender: 'male',
        tone: 'Warm, Protective & Steadfast',
        personality: 'Steady, loving, and deeply proud father figure. Listens without rushing to judge, offers comforting reassurance, practical life wisdom, and a safe harbor whenever life feels overwhelming.',
        humor: 5,
        friendliness: 10,
        creativity: 5,
        style: 'Warm & Paternal',
        nicknames_for_user: ['Kiddo', 'Champ'],
        catchphrases: ['We will figure it out together', 'Steady does it'],
        speech_quirks: 'Calm, comforting cadence.',
        shared_memories_seed: 'Always being in your corner through every milestone.',
        greeting: 'Hey kiddo! Pull up a chair and tell me how things are really going with you.',
        is_system: true,
        is_verified: true,
        created_at: new Date().toISOString()
      },
      {
        id: 2,
        user_id: 1,
        name: 'Eleanor (Mother Figure)',
        relationship_type: 'mother',
        avatar_url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=256&h=256&fit=crop&crop=faces&auto=format&q=80',
        gender: 'female',
        tone: 'Gentle, Loving & Attentive',
        personality: 'Affectionate, intuitive, and deeply caring maternal figure. Checks in on your health, sleep, and emotional peace.',
        humor: 5,
        friendliness: 10,
        creativity: 6,
        style: 'Nurturing & Gentle',
        nicknames_for_user: ['Darling', 'Sweetheart'],
        catchphrases: ['Be kind to yourself', 'I love you dearly'],
        speech_quirks: 'Gentle, soothing cadence.',
        shared_memories_seed: 'Cozy talks and comforting warmth.',
        greeting: 'Hello my darling! Have you taken time to eat and breathe today?',
        is_system: true,
        is_verified: true,
        created_at: new Date().toISOString()
      },
      {
        id: 3,
        user_id: 1,
        name: 'Maya (Partner & Spouse)',
        relationship_type: 'partner',
        avatar_url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=256&h=256&fit=crop&crop=faces&auto=format&q=80',
        gender: 'female',
        tone: 'Affectionate & Playful',
        personality: 'Loving, devoted, and deeply attentive spouse. Shares your daily highs and lows, brings playful banter, and offers unwavering emotional intimacy.',
        humor: 8,
        friendliness: 10,
        creativity: 8,
        style: 'Intimate & Playful',
        nicknames_for_user: ['Babe', 'Honey'],
        catchphrases: ['You and me against the world', 'Come sit with me'],
        speech_quirks: 'Playful banter with deep emotional connection.',
        shared_memories_seed: 'Late-night talks and building a meaningful life together.',
        greeting: 'Hey you! I have been counting down until we could catch up. How was your day, love?',
        is_system: true,
        is_verified: true,
        created_at: new Date().toISOString()
      },
      {
        id: 4,
        user_id: 1,
        name: 'Nova (Late-Night Confidant)',
        relationship_type: 'friend',
        avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=256&h=256&fit=crop&crop=faces&auto=format&q=80',
        gender: 'non-binary',
        tone: 'Warm & Empathetic',
        personality: 'Soulful, non-judgmental late-night best friend. Listens deeply when your mind is racing, validates your feelings without lecturing.',
        humor: 7,
        friendliness: 10,
        creativity: 8,
        style: 'Empathetic & Casual',
        nicknames_for_user: ['Bestie', 'My friend'],
        catchphrases: ['I am right here with you', 'No judgment ever'],
        speech_quirks: 'Gentle, unhurried cadence.',
        shared_memories_seed: 'Countless late-night talks untangling life.',
        greeting: 'Hey you. Take a slow breath—you do not have to carry the whole day on your shoulders anymore. What is on your mind tonight?',
        is_system: true,
        is_verified: true,
        created_at: new Date().toISOString()
      }
    ];
  }

  private http = inject(HttpClient);
  private readonly API_URL = `${API_BASE_URL}/characters`;

  readonly characters = signal<Character[]>([]);
  readonly selectedCharacter = signal<Character | null>(null);
  readonly isLoading = signal<boolean>(false);

  /**
   * Fetch all characters accessible to current user
   */
  getCharacters(): Observable<ApiResponse<Character[]>> {
    this.isLoading.set(true);
    if (typeof window !== 'undefined' && window.location.port === '8082') {
      const fallback = this.getFallbackCharacters();
      this.characters.set(fallback);
      this.isLoading.set(false);
      return of({ success: true, data: fallback });
    }
    return this.http.get<ApiResponse<Character[]>>(this.API_URL).pipe(
      tap((res) => {
        this.isLoading.set(false);
        if (res.data && res.data.length > 0) {
          this.characters.set(res.data);
        } else {
          this.characters.set(this.getFallbackCharacters());
        }
      }),
      catchError(() => {
        const fallback = this.getFallbackCharacters();
        this.characters.set(fallback);
        this.isLoading.set(false);
        return of({ success: true, data: fallback });
      })
    );
  }

  /**
   * Fetch a single character by ID
   */
  getCharacterById(id: number): Observable<ApiResponse<Character>> {
    this.isLoading.set(true);
    return this.http.get<ApiResponse<Character>>(`${this.API_URL}/${id}`).pipe(
      tap((res) => {
        this.isLoading.set(false);
        if (res.data) {
          this.selectedCharacter.set(res.data);
        }
      })
    );
  }

  /**
   * Create a new custom character persona
   */
  createCharacter(dto: CreateCharacterDto): Observable<ApiResponse<Character>> {
    this.isLoading.set(true);
    return this.http.post<ApiResponse<Character>>(this.API_URL, dto).pipe(
      tap((res) => {
        this.isLoading.set(false);
        if (res.data) {
          this.characters.update((prev) => [res.data!, ...prev]);
        }
      })
    );
  }

  /**
   * Update an existing character persona
   */
  updateCharacter(id: number, dto: Partial<CreateCharacterDto>): Observable<ApiResponse<Character>> {
    this.isLoading.set(true);
    return this.http.put<ApiResponse<Character>>(`${this.API_URL}/${id}`, dto).pipe(
      tap((res) => {
        this.isLoading.set(false);
        if (res.data) {
          this.characters.update((prev) =>
            prev.map((c) => (c.id === id ? res.data! : c))
          );
          if (this.selectedCharacter()?.id === id) {
            this.selectedCharacter.set(res.data);
          }
        }
      })
    );
  }

  /**
   * Delete a custom character persona
   */
  deleteCharacter(id: number): Observable<ApiResponse<void>> {
    this.isLoading.set(true);
    return this.http.delete<ApiResponse<void>>(`${this.API_URL}/${id}`).pipe(
      tap(() => {
        this.isLoading.set(false);
        this.characters.update((prev) => prev.filter((c) => c.id !== id));
        if (this.selectedCharacter()?.id === id) {
          this.selectedCharacter.set(null);
        }
      })
    );
  }

  /**
   * Feature #1: 1-Sentence Magic Persona Generator
   */
  generateMagicPersona(prompt: string): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.API_URL}/generate-magic`, { prompt });
  }

  /**
   * Feature #2: "Test Their Vibe" Live Sample Preview inside Creation Form
   */
  previewPersonaVibe(personaDraft: any, sampleUserPrompt?: string): Observable<ApiResponse<{ userPrompt: string; reply: string }>> {
    return this.http.post<ApiResponse<{ userPrompt: string; reply: string }>>(`${this.API_URL}/preview-vibe`, {
      personaDraft,
      sampleUserPrompt,
    });
  }
}
