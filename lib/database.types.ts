
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
"mfa_recovery_codes": { Row: { "id": string, "user_id": string, "code_hash": string, "used_at": string | null, "created_at": string }; ComputedFields: never; Insert: { "id"?: string, "user_id": string, "code_hash": string, "used_at"?: string | null, "created_at"?: string }; Update: { "id"?: string, "user_id"?: string, "code_hash"?: string, "used_at"?: string | null, "created_at"?: string }; Relationships: [] },
"mfa_recovery_secrets": { Row: { "user_id": string, "factor_id": string, "secret_enc": string, "created_at": string }; ComputedFields: never; Insert: { "user_id": string, "factor_id": string, "secret_enc": string, "created_at"?: string }; Update: { "user_id"?: string, "factor_id"?: string, "secret_enc"?: string, "created_at"?: string }; Relationships: [] },
"session_meta": { Row: { "session_id": string, "user_id": string, "country": string | null, "new_device": boolean, "created_at": string }; ComputedFields: never; Insert: { "session_id": string, "user_id"?: string, "country"?: string | null, "new_device"?: boolean, "created_at"?: string }; Update: { "session_id"?: string, "user_id"?: string, "country"?: string | null, "new_device"?: boolean, "created_at"?: string }; Relationships: [] },
"activity_events": { Row: { "id": string, "user_id": string, "category": string, "action": string, "detail": string | null, "new_device": boolean, "created_at": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "category": string, "action": string, "detail"?: string | null, "new_device"?: boolean, "created_at"?: string }; Update: { "id"?: string, "user_id"?: string, "category"?: string, "action"?: string, "detail"?: string | null, "new_device"?: boolean, "created_at"?: string }; Relationships: [] },
"duplicate_dismissals": { Row: { "id": string, "user_id": string, "kind": string, "pair_key": string, "created_at": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "kind": string, "pair_key": string, "created_at"?: string }; Update: { "id"?: string, "user_id"?: string, "kind"?: string, "pair_key"?: string, "created_at"?: string }; Relationships: [] },
"document_events": { Row: { "id": string, "user_id": string, "document_id": string | null, "document_title": string | null, "action": string, "detail": string | null, "created_at": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "document_id"?: string | null, "document_title"?: string | null, "action": string, "detail"?: string | null, "created_at"?: string }; Update: { "id"?: string, "user_id"?: string, "document_id"?: string | null, "document_title"?: string | null, "action"?: string, "detail"?: string | null, "created_at"?: string }; Relationships: [] },
"emergency_links": { Row: { "id": string, "user_id": string, "token_hash": string, "code_hash": string, "code_salt": string, "document_ids": string[], "label": string | null, "expires_at": string, "revoked_at": string | null, "access_count": number, "failed_attempts": number, "locked_until": string | null, "session_hash": string | null, "session_until": string | null, "last_access_at": string | null, "created_at": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "token_hash": string, "code_hash": string, "code_salt": string, "document_ids": string[], "label"?: string | null, "expires_at": string, "revoked_at"?: string | null, "access_count"?: number, "failed_attempts"?: number, "locked_until"?: string | null, "session_hash"?: string | null, "session_until"?: string | null, "last_access_at"?: string | null, "created_at"?: string }; Update: { "id"?: string, "user_id"?: string, "token_hash"?: string, "code_hash"?: string, "code_salt"?: string, "document_ids"?: string[], "label"?: string | null, "expires_at"?: string, "revoked_at"?: string | null, "access_count"?: number, "failed_attempts"?: number, "locked_until"?: string | null, "session_hash"?: string | null, "session_until"?: string | null, "last_access_at"?: string | null, "created_at"?: string }; Relationships: [] },
"memory_prompt_skips": { Row: { "user_id": string, "trip_id": string, "date": string, "created_at": string }; ComputedFields: never; Insert: { "user_id"?: string, "trip_id": string, "date": string, "created_at"?: string }; Update: { "user_id"?: string, "trip_id"?: string, "date"?: string, "created_at"?: string }; Relationships: [] },
"booking_documents": { Row: { "booking_id": string, "document_id": string, "user_id": string, "created_at": string }; ComputedFields: never; Insert: { "booking_id": string, "document_id": string, "user_id"?: string, "created_at"?: string }; Update: { "booking_id"?: string, "document_id"?: string, "user_id"?: string, "created_at"?: string }; Relationships: [] },
"ai_settings": { Row: { "user_id": string, "updated_at": string, "monthly_limit_usd": number | null, "daily_limit_usd": number | null, "assistant_model": string | null, "extraction_model": string | null, "features": Json, "retention": string }; ComputedFields: never; Insert: { "user_id"?: string, "updated_at"?: string, "monthly_limit_usd"?: number | null, "daily_limit_usd"?: number | null, "assistant_model"?: string | null, "extraction_model"?: string | null, "features"?: Json, "retention"?: string }; Update: { "user_id"?: string, "updated_at"?: string, "monthly_limit_usd"?: number | null, "daily_limit_usd"?: number | null, "assistant_model"?: string | null, "extraction_model"?: string | null, "features"?: Json, "retention"?: string }; Relationships: [] },
"ai_usage": { Row: { "id": string, "user_id": string, "created_at": string, "feature": string, "model": string, "input_tokens": number, "output_tokens": number, "cache_read_tokens": number, "cache_write_tokens": number, "web_searches": number, "cost_usd": number }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "feature": string, "model": string, "input_tokens"?: number, "output_tokens"?: number, "cache_read_tokens"?: number, "cache_write_tokens"?: number, "web_searches"?: number, "cost_usd"?: number }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "feature"?: string, "model"?: string, "input_tokens"?: number, "output_tokens"?: number, "cache_read_tokens"?: number, "cache_write_tokens"?: number, "web_searches"?: number, "cost_usd"?: number }; Relationships: [] },
"ai_conversations": { Row: { "id": string, "user_id": string, "created_at": string, "updated_at": string, "title": string | null, "pinned": boolean, "source": string, "meta": Json | null }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "title"?: string | null, "pinned"?: boolean, "source"?: string, "meta"?: Json | null }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "title"?: string | null, "pinned"?: boolean, "source"?: string, "meta"?: Json | null }; Relationships: [] },
"ai_messages": { Row: { "id": string, "user_id": string, "created_at": string, "conversation_id": string, "seq": number, "role": string, "content": Json }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "conversation_id": string, "seq": number, "role": string, "content": Json }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "conversation_id"?: string, "seq"?: number, "role"?: string, "content"?: Json }; Relationships: [] },
"languages": { Row: { "user_id": string, "code": string, "created_at": string, "name": string, "script": string, "countries": string[], "voice_uri": string | null, "directions": string[] | null, "typing": boolean | null, "new_per_day": number | null, "goal_minutes": number | null, "known": boolean, "alphabet_progress": Json }; ComputedFields: never; Insert: { "user_id"?: string, "code": string, "created_at"?: string, "name": string, "script"?: string, "countries"?: string[], "voice_uri"?: string | null, "directions"?: string[] | null, "typing"?: boolean | null, "new_per_day"?: number | null, "goal_minutes"?: number | null, "known"?: boolean, "alphabet_progress"?: Json }; Update: { "user_id"?: string, "code"?: string, "created_at"?: string, "name"?: string, "script"?: string, "countries"?: string[], "voice_uri"?: string | null, "directions"?: string[] | null, "typing"?: boolean | null, "new_per_day"?: number | null, "goal_minutes"?: number | null, "known"?: boolean, "alphabet_progress"?: Json }; Relationships: [] },
"phrases": { Row: { "id": string, "user_id": string, "created_at": string, "updated_at": string, "language": string, "english": string, "local_text": string, "transliteration": string | null, "category": string, "notes": string | null, "favorite": boolean, "source": string, "verified": boolean }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "language": string, "english": string, "local_text": string, "transliteration"?: string | null, "category"?: string, "notes"?: string | null, "favorite"?: boolean, "source"?: string, "verified"?: boolean }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "language"?: string, "english"?: string, "local_text"?: string, "transliteration"?: string | null, "category"?: string, "notes"?: string | null, "favorite"?: boolean, "source"?: string, "verified"?: boolean }; Relationships: [] },
"srs_cards": { Row: { "id": string, "user_id": string, "created_at": string, "phrase_id": string, "language": string, "direction": string, "ease": number, "interval_days": number, "reps": number, "lapses": number, "due_at": string, "last_review_at": string | null }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "phrase_id": string, "language": string, "direction": string, "ease"?: number, "interval_days"?: number, "reps"?: number, "lapses"?: number, "due_at"?: string, "last_review_at"?: string | null }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "phrase_id"?: string, "language"?: string, "direction"?: string, "ease"?: number, "interval_days"?: number, "reps"?: number, "lapses"?: number, "due_at"?: string, "last_review_at"?: string | null }; Relationships: [] },
"srs_reviews": { Row: { "id": string, "user_id": string, "card_id": string, "language": string, "rating": number, "reviewed_at": string, "duration_ms": number }; ComputedFields: never; Insert: { "id": string, "user_id"?: string, "card_id": string, "language": string, "rating": number, "reviewed_at": string, "duration_ms"?: number }; Update: { "id"?: string, "user_id"?: string, "card_id"?: string, "language"?: string, "rating"?: number, "reviewed_at"?: string, "duration_ms"?: number }; Relationships: [] },
"inspiration_boards": { Row: { "id": string, "user_id": string, "created_at": string, "name": string, "trip_id": string | null, "cover_path": string | null, "is_default": boolean }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "name": string, "trip_id"?: string | null, "cover_path"?: string | null, "is_default"?: boolean }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "name"?: string, "trip_id"?: string | null, "cover_path"?: string | null, "is_default"?: boolean }; Relationships: [] },
"inspiration_items": { Row: { "id": string, "user_id": string, "created_at": string, "type": string, "url": string | null, "source": string, "title": string | null, "author": string | null, "thumb_path": string | null, "image_path": string | null, "caption": string | null, "note": string | null, "tags": string[], "trip_id": string | null, "city_id": string | null, "board_id": string | null, "status": string, "meta": Json, "extraction": string | null, "extraction_note": string | null }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "type": string, "url"?: string | null, "source"?: string, "title"?: string | null, "author"?: string | null, "thumb_path"?: string | null, "image_path"?: string | null, "caption"?: string | null, "note"?: string | null, "tags"?: string[], "trip_id"?: string | null, "city_id"?: string | null, "board_id"?: string | null, "status"?: string, "meta"?: Json, "extraction"?: string | null, "extraction_note"?: string | null }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "type"?: string, "url"?: string | null, "source"?: string, "title"?: string | null, "author"?: string | null, "thumb_path"?: string | null, "image_path"?: string | null, "caption"?: string | null, "note"?: string | null, "tags"?: string[], "trip_id"?: string | null, "city_id"?: string | null, "board_id"?: string | null, "status"?: string, "meta"?: Json, "extraction"?: string | null, "extraction_note"?: string | null }; Relationships: [] },
"inspiration_suggestions": { Row: { "id": string, "user_id": string, "created_at": string, "item_id": string, "name": string, "category": string, "city_name": string | null, "country_code": string | null, "lat": number | null, "lng": number | null, "address": string | null, "why": string | null, "quote": string | null, "confidence": number | null, "needs_location": boolean, "city_id": string | null, "match_place_id": string | null, "place_id": string | null, "status": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "item_id": string, "name": string, "category"?: string, "city_name"?: string | null, "country_code"?: string | null, "lat"?: number | null, "lng"?: number | null, "address"?: string | null, "why"?: string | null, "quote"?: string | null, "confidence"?: number | null, "needs_location"?: boolean, "city_id"?: string | null, "match_place_id"?: string | null, "place_id"?: string | null, "status"?: string }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "item_id"?: string, "name"?: string, "category"?: string, "city_name"?: string | null, "country_code"?: string | null, "lat"?: number | null, "lng"?: number | null, "address"?: string | null, "why"?: string | null, "quote"?: string | null, "confidence"?: number | null, "needs_location"?: boolean, "city_id"?: string | null, "match_place_id"?: string | null, "place_id"?: string | null, "status"?: string }; Relationships: [] },
"events": { Row: { "id": string, "user_id": string, "created_at": string, "title": string, "category": string, "start_date": string, "end_date": string | null, "start_time": string | null, "end_time": string | null, "tz": string | null, "country_code": string | null, "trip_id": string | null, "city_id": string | null, "venue": string | null, "place_id": string | null, "url": string | null, "price": number | null, "currency": string | null, "source": string, "source_ref": string | null, "sources": Json, "status": string, "notes": string | null, "itinerary_item_id": string | null, "booking_id": string | null }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "title": string, "category"?: string, "start_date": string, "end_date"?: string | null, "start_time"?: string | null, "end_time"?: string | null, "tz"?: string | null, "country_code"?: string | null, "trip_id"?: string | null, "city_id"?: string | null, "venue"?: string | null, "place_id"?: string | null, "url"?: string | null, "price"?: number | null, "currency"?: string | null, "source"?: string, "source_ref"?: string | null, "sources"?: Json, "status"?: string, "notes"?: string | null, "itinerary_item_id"?: string | null, "booking_id"?: string | null }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "title"?: string, "category"?: string, "start_date"?: string, "end_date"?: string | null, "start_time"?: string | null, "end_time"?: string | null, "tz"?: string | null, "country_code"?: string | null, "trip_id"?: string | null, "city_id"?: string | null, "venue"?: string | null, "place_id"?: string | null, "url"?: string | null, "price"?: number | null, "currency"?: string | null, "source"?: string, "source_ref"?: string | null, "sources"?: Json, "status"?: string, "notes"?: string | null, "itinerary_item_id"?: string | null, "booking_id"?: string | null }; Relationships: [] },
"flights": { Row: { "id": string, "user_id": string, "created_at": string, "updated_at": string, "booking_id": string | null, "trip_id": string | null, "source": string, "date": string, "airline_code": string | null, "airline_name": string | null, "flight_number": string | null, "from_code": string | null, "from_name": string | null, "from_city": string | null, "from_country": string | null, "from_lat": number | null, "from_lng": number | null, "from_tz": string | null, "to_code": string | null, "to_name": string | null, "to_city": string | null, "to_country": string | null, "to_lat": number | null, "to_lng": number | null, "to_tz": string | null, "dep_local": string | null, "arr_local": string | null, "aircraft": string | null, "seat": string | null, "seat_position": string | null, "cabin": string | null, "reason": string | null, "notes": string | null, "status": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "booking_id"?: string | null, "trip_id"?: string | null, "source"?: string, "date": string, "airline_code"?: string | null, "airline_name"?: string | null, "flight_number"?: string | null, "from_code"?: string | null, "from_name"?: string | null, "from_city"?: string | null, "from_country"?: string | null, "from_lat"?: number | null, "from_lng"?: number | null, "from_tz"?: string | null, "to_code"?: string | null, "to_name"?: string | null, "to_city"?: string | null, "to_country"?: string | null, "to_lat"?: number | null, "to_lng"?: number | null, "to_tz"?: string | null, "dep_local"?: string | null, "arr_local"?: string | null, "aircraft"?: string | null, "seat"?: string | null, "seat_position"?: string | null, "cabin"?: string | null, "reason"?: string | null, "notes"?: string | null, "status"?: string }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "booking_id"?: string | null, "trip_id"?: string | null, "source"?: string, "date"?: string, "airline_code"?: string | null, "airline_name"?: string | null, "flight_number"?: string | null, "from_code"?: string | null, "from_name"?: string | null, "from_city"?: string | null, "from_country"?: string | null, "from_lat"?: number | null, "from_lng"?: number | null, "from_tz"?: string | null, "to_code"?: string | null, "to_name"?: string | null, "to_city"?: string | null, "to_country"?: string | null, "to_lat"?: number | null, "to_lng"?: number | null, "to_tz"?: string | null, "dep_local"?: string | null, "arr_local"?: string | null, "aircraft"?: string | null, "seat"?: string | null, "seat_position"?: string | null, "cabin"?: string | null, "reason"?: string | null, "notes"?: string | null, "status"?: string }; Relationships: [] },
"collections": { Row: { "id": string, "user_id": string, "created_at": string, "name": string, "icon": string | null, "description": string | null, "order_index": number }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "name": string, "icon"?: string | null, "description"?: string | null, "order_index"?: number }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "name"?: string, "icon"?: string | null, "description"?: string | null, "order_index"?: number }; Relationships: [] },
"collection_items": { Row: { "id": string, "user_id": string, "created_at": string, "updated_at": string, "builtin": string | null, "collection_id": string | null, "item_key": string, "name": string | null, "country_code": string | null, "lat": number | null, "lng": number | null, "status": string | null, "visited_on": string | null, "place_id": string | null, "memory_id": string | null, "trip_id": string | null, "note": string | null, "dismissed_at": string | null, "order_index": number }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "builtin"?: string | null, "collection_id"?: string | null, "item_key": string, "name"?: string | null, "country_code"?: string | null, "lat"?: number | null, "lng"?: number | null, "status"?: string | null, "visited_on"?: string | null, "place_id"?: string | null, "memory_id"?: string | null, "trip_id"?: string | null, "note"?: string | null, "dismissed_at"?: string | null, "order_index"?: number }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "builtin"?: string | null, "collection_id"?: string | null, "item_key"?: string, "name"?: string | null, "country_code"?: string | null, "lat"?: number | null, "lng"?: number | null, "status"?: string | null, "visited_on"?: string | null, "place_id"?: string | null, "memory_id"?: string | null, "trip_id"?: string | null, "note"?: string | null, "dismissed_at"?: string | null, "order_index"?: number }; Relationships: [] },
"dishes": { Row: { "id": string, "user_id": string, "created_at": string, "updated_at": string, "name": string, "local_name": string | null, "transliteration": string | null, "country_code": string, "category": string, "description": string | null, "flags": string[], "status": string, "tried_on": string | null, "city_id": string | null, "city_name": string | null, "place_id": string | null, "trip_id": string | null, "rating": number | null, "price": number | null, "currency": string | null, "notes": string | null, "source": string }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "name": string, "local_name"?: string | null, "transliteration"?: string | null, "country_code": string, "category"?: string, "description"?: string | null, "flags"?: string[], "status"?: string, "tried_on"?: string | null, "city_id"?: string | null, "city_name"?: string | null, "place_id"?: string | null, "trip_id"?: string | null, "rating"?: number | null, "price"?: number | null, "currency"?: string | null, "notes"?: string | null, "source"?: string }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "updated_at"?: string, "name"?: string, "local_name"?: string | null, "transliteration"?: string | null, "country_code"?: string, "category"?: string, "description"?: string | null, "flags"?: string[], "status"?: string, "tried_on"?: string | null, "city_id"?: string | null, "city_name"?: string | null, "place_id"?: string | null, "trip_id"?: string | null, "rating"?: number | null, "price"?: number | null, "currency"?: string | null, "notes"?: string | null, "source"?: string }; Relationships: [] },
"holiday_cache": { Row: { "user_id": string, "country_code": string, "year": number, "fetched_at": string, "supported": boolean, "holidays": Json }; ComputedFields: never; Insert: { "user_id"?: string, "country_code": string, "year": number, "fetched_at"?: string, "supported"?: boolean, "holidays"?: Json }; Update: { "user_id"?: string, "country_code"?: string, "year"?: number, "fetched_at"?: string, "supported"?: boolean, "holidays"?: Json }; Relationships: [] },
"event_searches": { Row: { "user_id": string, "key": string, "searched_at": string, "found": number }; ComputedFields: never; Insert: { "user_id"?: string, "key": string, "searched_at"?: string, "found"?: number }; Update: { "user_id"?: string, "key"?: string, "searched_at"?: string, "found"?: number }; Relationships: [] },
"medical_cards": { Row: { "user_id": string, "enabled": boolean, "fields": Json, "translation": Json | null, "updated_at": string }; ComputedFields: never; Insert: { "user_id"?: string, "enabled"?: boolean, "fields"?: Json, "translation"?: Json | null, "updated_at"?: string }; Update: { "user_id"?: string, "enabled"?: boolean, "fields"?: Json, "translation"?: Json | null, "updated_at"?: string }; Relationships: [] },
"language_settings": { Row: { "user_id": string, "updated_at": string, "directions": string[], "typing": boolean, "new_per_day": number, "goal_minutes": number, "reminder_on": boolean, "reminder_time": string, "quiet_start": string | null, "quiet_end": string | null, "tts_rate": number, "show_translit": boolean }; ComputedFields: never; Insert: { "user_id"?: string, "updated_at"?: string, "directions"?: string[], "typing"?: boolean, "new_per_day"?: number, "goal_minutes"?: number, "reminder_on"?: boolean, "reminder_time"?: string, "quiet_start"?: string | null, "quiet_end"?: string | null, "tts_rate"?: number, "show_translit"?: boolean }; Update: { "user_id"?: string, "updated_at"?: string, "directions"?: string[], "typing"?: boolean, "new_per_day"?: number, "goal_minutes"?: number, "reminder_on"?: boolean, "reminder_time"?: string, "quiet_start"?: string | null, "quiet_end"?: string | null, "tts_rate"?: number, "show_translit"?: boolean }; Relationships: [] },
"ai_proposals": { Row: { "id": string, "user_id": string, "created_at": string, "conversation_id": string, "tool_use_id": string, "kind": string, "title": string, "payload": Json, "base_version": string, "status": string, "result": Json | null, "applied_version": string | null, "applied_at": string | null, "notified": boolean }; ComputedFields: never; Insert: { "id"?: string, "user_id"?: string, "created_at"?: string, "conversation_id": string, "tool_use_id": string, "kind": string, "title": string, "payload": Json, "base_version": string, "status"?: string, "result"?: Json | null, "applied_version"?: string | null, "applied_at"?: string | null, "notified"?: boolean }; Update: { "id"?: string, "user_id"?: string, "created_at"?: string, "conversation_id"?: string, "tool_use_id"?: string, "kind"?: string, "title"?: string, "payload"?: Json, "base_version"?: string, "status"?: string, "result"?: Json | null, "applied_version"?: string | null, "applied_at"?: string | null, "notified"?: boolean }; Relationships: [] },
            "country_reviews": {
                  Row: {
                    "best_experience": string | null,"best_food": string | null,"completed_at": string | null,"created_at": string,"dismissed_at": string | null,"enough_days": number | null,"id": string,"next_visit": string[],"overpriced": string | null,"recommended_hotel": string | null,"return_again": string | null,"trip_country_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "best_experience"?: string | null,"best_food"?: string | null,"completed_at"?: string | null,"created_at"?: string,"dismissed_at"?: string | null,"enough_days"?: number | null,"id"?: string,"next_visit"?: string[],"overpriced"?: string | null,"recommended_hotel"?: string | null,"return_again"?: string | null,"trip_country_id": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "best_experience"?: string | null,"best_food"?: string | null,"completed_at"?: string | null,"created_at"?: string,"dismissed_at"?: string | null,"enough_days"?: number | null,"id"?: string,"next_visit"?: string[],"overpriced"?: string | null,"recommended_hotel"?: string | null,"return_again"?: string | null,"trip_country_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "country_reviews_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: true
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    }
                  ]
                },"date_shifts": {
                  Row: {
                    "changes": Json,"created_at": string,"days": number,"id": string,"label": string,"trip_id": string,"undone_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changes": Json,"created_at"?: string,"days": number,"id"?: string,"label": string,"trip_id": string,"undone_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "changes"?: Json,"created_at"?: string,"days"?: number,"id"?: string,"label"?: string,"trip_id"?: string,"undone_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "date_shifts_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "city_id": string | null,"confirmation_no": string | null,"cost": number | null,"created_at": string,"currency": string | null,"document_id": string | null,"end_at": string | null,"from_label": string | null,"id": string,"start_at": string | null,"status": string,"title": string,"to_label": string | null,"trip_country_id": string | null,"trip_id": string,"type": string,"user_id": string,"place_id"?: string | null,"day_id"?: string | null,"start_tz"?: string | null,"end_tz"?: string | null,"tz_guessed"?: boolean,"from_city"?: string | null,"payment_status"?: string,"amount_paid"?: number | null,"payment_due"?: string | null,"free_cancel_until"?: string | null,"notes"?: string | null,"details"?: Json
                  }
                  ComputedFields: never
                  Insert: {
                    "city_id"?: string | null,"confirmation_no"?: string | null,"cost"?: number | null,"created_at"?: string,"currency"?: string | null,"document_id"?: string | null,"end_at"?: string | null,"from_label"?: string | null,"id"?: string,"start_at"?: string | null,"status"?: string,"title": string,"to_label"?: string | null,"trip_country_id"?: string | null,"trip_id": string,"type"?: string,"user_id"?: string,"place_id"?: string | null,"day_id"?: string | null,"start_tz"?: string | null,"end_tz"?: string | null,"tz_guessed"?: boolean,"from_city"?: string | null,"payment_status"?: string,"amount_paid"?: number | null,"payment_due"?: string | null,"free_cancel_until"?: string | null,"notes"?: string | null,"details"?: Json
                  }
                  Update: {
                    "city_id"?: string | null,"confirmation_no"?: string | null,"cost"?: number | null,"created_at"?: string,"currency"?: string | null,"document_id"?: string | null,"end_at"?: string | null,"from_label"?: string | null,"id"?: string,"start_at"?: string | null,"status"?: string,"title"?: string,"to_label"?: string | null,"trip_country_id"?: string | null,"trip_id"?: string,"type"?: string,"user_id"?: string,"place_id"?: string | null,"day_id"?: string | null,"start_tz"?: string | null,"end_tz"?: string | null,"tz_guessed"?: boolean,"from_city"?: string | null,"payment_status"?: string,"amount_paid"?: number | null,"payment_due"?: string | null,"free_cancel_until"?: string | null,"notes"?: string | null,"details"?: Json
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_transactions": {
                  Row: {
                    "amount": number,"counter_amount": number | null,"counter_currency": string | null,"created_at": string,"date": string,"effective_rate": number | null,"expense_id": string | null,"fee_amount": number | null,"fee_currency": string | null,"fee_expense_id": string | null,"id": string,"linked_transaction_id": string | null,"mid_market_rate": number | null,"note": string | null,"type": string,"user_id": string,"wallet_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"counter_amount"?: number | null,"counter_currency"?: string | null,"created_at"?: string,"date"?: string,"effective_rate"?: number | null,"expense_id"?: string | null,"fee_amount"?: number | null,"fee_currency"?: string | null,"fee_expense_id"?: string | null,"id"?: string,"linked_transaction_id"?: string | null,"mid_market_rate"?: number | null,"note"?: string | null,"type": string,"user_id"?: string,"wallet_id": string
                  }
                  Update: {
                    "amount"?: number,"counter_amount"?: number | null,"counter_currency"?: string | null,"created_at"?: string,"date"?: string,"effective_rate"?: number | null,"expense_id"?: string | null,"fee_amount"?: number | null,"fee_currency"?: string | null,"fee_expense_id"?: string | null,"id"?: string,"linked_transaction_id"?: string | null,"mid_market_rate"?: number | null,"note"?: string | null,"type"?: string,"user_id"?: string,"wallet_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_transactions_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_transactions_fee_expense_id_fkey"
      columns: ["fee_expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_transactions_wallet_id_fkey"
      columns: ["wallet_id"]
isOneToOne: false
      referencedRelation: "cash_wallets"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_wallets": {
                  Row: {"trip_id"?: string | null,"archived_at"?: string | null,
                    "created_at": string,"currency": string,"id": string,"label": string | null,"low_balance_alert": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {"trip_id"?: string | null,"archived_at"?: string | null,
                    "created_at"?: string,"currency": string,"id"?: string,"label"?: string | null,"low_balance_alert"?: number | null,"user_id"?: string
                  }
                  Update: {"trip_id"?: string | null,"archived_at"?: string | null,
                    "created_at"?: string,"currency"?: string,"id"?: string,"label"?: string | null,"low_balance_alert"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cities": {
                  Row: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,"transfer_notes"?: Json,"budget_cap"?: number | null,"local_info"?: Json,
                    "arrive_date": string | null,"cover_path": string | null,"created_at": string,"depart_date": string | null,"id": string,"lat": number | null,"lng": number | null,"name": string,"notes": string | null,"order_index": number,"status": string,"timezone": string | null,"transport_mode": string | null,"transport_note": string | null,"trip_country_id": string,"user_id": string,"cover_attempts": number,"cover_checked_at": string | null,"cover_error": string | null,"cover_status": string | null
                  }
                  ComputedFields: never
                  Insert: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,"transfer_notes"?: Json,"budget_cap"?: number | null,"local_info"?: Json,
                    "arrive_date"?: string | null,"cover_path"?: string | null,"created_at"?: string,"depart_date"?: string | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name": string,"notes"?: string | null,"order_index"?: number,"status"?: string,"timezone"?: string | null,"transport_mode"?: string | null,"transport_note"?: string | null,"trip_country_id": string,"user_id"?: string,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null
                  }
                  Update: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,"transfer_notes"?: Json,"budget_cap"?: number | null,"local_info"?: Json,
                    "arrive_date"?: string | null,"cover_path"?: string | null,"created_at"?: string,"depart_date"?: string | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name"?: string,"notes"?: string | null,"order_index"?: number,"status"?: string,"timezone"?: string | null,"transport_mode"?: string | null,"transport_note"?: string | null,"trip_country_id"?: string,"user_id"?: string,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cities_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    }
                  ]
                },"country_info_overrides": {
                  Row: {
                    "country_code": string,"created_at": string,"embassy_address": string | null,"embassy_name": string | null,"embassy_email": string | null,"embassy_emergency_phone": string | null,"embassy_phone": string | null,"embassy_url": string | null,"emergency_ambulance": string | null,"emergency_fire": string | null,"emergency_general": string | null,"emergency_police": string | null,"frequency": string | null,"id": string,"notes": string | null,"payments_atm": string | null,"payments_cards": string | null,"payments_cash": string | null,"payments_cash_currency": string | null,"payments_networks": string | null,"plugs": (string)[] | null,"sim_tips": string | null,"tap_water": string | null,"tipping": string | null,"user_id": string,"voltage": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code": string,"created_at"?: string,"embassy_address"?: string | null,"embassy_name"?: string | null,"embassy_email"?: string | null,"embassy_emergency_phone"?: string | null,"embassy_phone"?: string | null,"embassy_url"?: string | null,"emergency_ambulance"?: string | null,"emergency_fire"?: string | null,"emergency_general"?: string | null,"emergency_police"?: string | null,"frequency"?: string | null,"id"?: string,"notes"?: string | null,"payments_atm"?: string | null,"payments_cards"?: string | null,"payments_cash"?: string | null,"payments_cash_currency"?: string | null,"payments_networks"?: string | null,"plugs"?: (string)[] | null,"sim_tips"?: string | null,"tap_water"?: string | null,"tipping"?: string | null,"user_id"?: string,"voltage"?: string | null
                  }
                  Update: {
                    "country_code"?: string,"created_at"?: string,"embassy_address"?: string | null,"embassy_name"?: string | null,"embassy_email"?: string | null,"embassy_emergency_phone"?: string | null,"embassy_phone"?: string | null,"embassy_url"?: string | null,"emergency_ambulance"?: string | null,"emergency_fire"?: string | null,"emergency_general"?: string | null,"emergency_police"?: string | null,"frequency"?: string | null,"id"?: string,"notes"?: string | null,"payments_atm"?: string | null,"payments_cards"?: string | null,"payments_cash"?: string | null,"payments_cash_currency"?: string | null,"payments_networks"?: string | null,"plugs"?: (string)[] | null,"sim_tips"?: string | null,"tap_water"?: string | null,"tipping"?: string | null,"user_id"?: string,"voltage"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"expiry_date": string | null,"file_name": string | null,"file_path": string | null,"id": string,"is_sample": boolean,"issue_date": string | null,"mime_type": string | null,"notes": string | null,"reference_no": string | null,"sensitive": boolean,"size_bytes": number | null,"title": string,"trip_country_id": string | null,"trip_id": string | null,"type": string,"archived_at"?: string | null,"replaced_by"?: string | null,"page_count"?: number | null,"details"?: Json,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expiry_date"?: string | null,"file_name"?: string | null,"file_path"?: string | null,"id"?: string,"is_sample"?: boolean,"issue_date"?: string | null,"mime_type"?: string | null,"notes"?: string | null,"reference_no"?: string | null,"sensitive"?: boolean,"size_bytes"?: number | null,"title": string,"trip_country_id"?: string | null,"trip_id"?: string | null,"type"?: string,"archived_at"?: string | null,"replaced_by"?: string | null,"page_count"?: number | null,"details"?: Json,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"expiry_date"?: string | null,"file_name"?: string | null,"file_path"?: string | null,"id"?: string,"is_sample"?: boolean,"issue_date"?: string | null,"mime_type"?: string | null,"notes"?: string | null,"reference_no"?: string | null,"sensitive"?: boolean,"size_bytes"?: number | null,"title"?: string,"trip_country_id"?: string | null,"trip_id"?: string | null,"type"?: string,"archived_at"?: string | null,"replaced_by"?: string | null,"page_count"?: number | null,"details"?: Json,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"entry_requirements": {
                  Row: {
                    "allowed_stay_days": number | null,"applied_on": string | null,"apply_by": string | null,"checklist": NonNullable<Json>,"country_code": string,"created_at": string,"document_id": string | null,"fee": number | null,"fee_currency": string | null,"id": string,"last_verified_on": string | null,"notes": string | null,"official_url": string | null,"passport_country": string | null,"requirement_type": string,"status": string,"trip_country_id": string,"user_id": string,"valid_from": string | null,"valid_until": string | null,"validity_rule_from": string | null,"validity_rule_months": number | null,"validity_rule_passport": string | null,"processing_days"?: number | null,"application_ref"?: string | null,"expense_id"?: string | null,"draft_source"?: string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_stay_days"?: number | null,"applied_on"?: string | null,"apply_by"?: string | null,"checklist"?: NonNullable<Json>,"country_code": string,"created_at"?: string,"document_id"?: string | null,"fee"?: number | null,"fee_currency"?: string | null,"id"?: string,"last_verified_on"?: string | null,"notes"?: string | null,"official_url"?: string | null,"passport_country"?: string | null,"requirement_type"?: string,"status"?: string,"trip_country_id": string,"user_id"?: string,"valid_from"?: string | null,"valid_until"?: string | null,"validity_rule_from"?: string | null,"validity_rule_months"?: number | null,"validity_rule_passport"?: string | null,"processing_days"?: number | null,"application_ref"?: string | null,"expense_id"?: string | null,"draft_source"?: string | null
                  }
                  Update: {
                    "allowed_stay_days"?: number | null,"applied_on"?: string | null,"apply_by"?: string | null,"checklist"?: NonNullable<Json>,"country_code"?: string,"created_at"?: string,"document_id"?: string | null,"fee"?: number | null,"fee_currency"?: string | null,"id"?: string,"last_verified_on"?: string | null,"notes"?: string | null,"official_url"?: string | null,"passport_country"?: string | null,"requirement_type"?: string,"status"?: string,"trip_country_id"?: string,"user_id"?: string,"valid_from"?: string | null,"valid_until"?: string | null,"validity_rule_from"?: string | null,"validity_rule_months"?: number | null,"validity_rule_passport"?: string | null,"processing_days"?: number | null,"application_ref"?: string | null,"expense_id"?: string | null,"draft_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "entry_requirements_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entry_requirements_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: true
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {"scope"?: string | null,"booking_id"?: string | null,"estimate_id"?: string | null,"estimate_amount_base"?: number | null,"per_day_rate"?: number | null,"per_day_days"?: number | null,"card_label"?: string | null,"cancelled_at"?: string | null,"review_note"?: string | null,
                    "amount": number,"amount_base": number,"category": string,"city_id": string | null,"created_at": string,"currency": string,"date": string,"fx_rate": number,"id": string,"kind": string,"notes": string | null,"payment_method": string,"title": string | null,"trip_country_id": string | null,"trip_id": string,"user_id": string,"wallet_id": string | null
                  }
                  ComputedFields: never
                  Insert: {"scope"?: string | null,"booking_id"?: string | null,"estimate_id"?: string | null,"estimate_amount_base"?: number | null,"per_day_rate"?: number | null,"per_day_days"?: number | null,"card_label"?: string | null,"cancelled_at"?: string | null,"review_note"?: string | null,
                    "amount": number,"amount_base": number,"category"?: string,"city_id"?: string | null,"created_at"?: string,"currency"?: string,"date"?: string,"fx_rate"?: number,"id"?: string,"kind"?: string,"notes"?: string | null,"payment_method"?: string,"title"?: string | null,"trip_country_id"?: string | null,"trip_id": string,"user_id"?: string,"wallet_id"?: string | null
                  }
                  Update: {"scope"?: string | null,"booking_id"?: string | null,"estimate_id"?: string | null,"estimate_amount_base"?: number | null,"per_day_rate"?: number | null,"per_day_days"?: number | null,"card_label"?: string | null,"cancelled_at"?: string | null,"review_note"?: string | null,
                    "amount"?: number,"amount_base"?: number,"category"?: string,"city_id"?: string | null,"created_at"?: string,"currency"?: string,"date"?: string,"fx_rate"?: number,"id"?: string,"kind"?: string,"notes"?: string | null,"payment_method"?: string,"title"?: string | null,"trip_country_id"?: string | null,"trip_id"?: string,"user_id"?: string,"wallet_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_wallet_id_fkey"
      columns: ["wallet_id"]
isOneToOne: false
      referencedRelation: "cash_wallets"
      referencedColumns: ["id"]
    }
                  ]
                },"itinerary_days": {
                  Row: {
                    "city_id": string | null,"created_at": string,"date": string | null,"day_number": number,"id": string,"notes": string | null,"title": string | null,"trip_country_id": string,"user_id": string,"both_cities"?: boolean,"auto_time"?: boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "city_id"?: string | null,"created_at"?: string,"date"?: string | null,"day_number": number,"id"?: string,"notes"?: string | null,"title"?: string | null,"trip_country_id": string,"user_id"?: string,"both_cities"?: boolean,"auto_time"?: boolean
                  }
                  Update: {
                    "city_id"?: string | null,"created_at"?: string,"date"?: string | null,"day_number"?: number,"id"?: string,"notes"?: string | null,"title"?: string | null,"trip_country_id"?: string,"user_id"?: string,"both_cities"?: boolean,"auto_time"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "itinerary_days_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "itinerary_days_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    }
                  ]
                },"itinerary_items": {
                  Row: {
                    "created_at": string,"day_id": string,"done": boolean,"end_time": string | null,"id": string,"notes": string | null,"order_index": number,"place_id": string | null,"start_time": string | null,"title": string,"type": string,"user_id": string,"duration_minutes"?: number | null,"booking_id"?: string | null,"keep_time"?: boolean,"kind"?: string | null,"fixed_time"?: boolean,"travel_mode"?: string | null,"travel_minutes"?: number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day_id": string,"done"?: boolean,"end_time"?: string | null,"id"?: string,"notes"?: string | null,"order_index"?: number,"place_id"?: string | null,"start_time"?: string | null,"title": string,"type"?: string,"user_id"?: string,"duration_minutes"?: number | null,"booking_id"?: string | null,"keep_time"?: boolean,"kind"?: string | null,"fixed_time"?: boolean,"travel_mode"?: string | null,"travel_minutes"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"day_id"?: string,"done"?: boolean,"end_time"?: string | null,"id"?: string,"notes"?: string | null,"order_index"?: number,"place_id"?: string | null,"start_time"?: string | null,"title"?: string,"type"?: string,"user_id"?: string,"duration_minutes"?: number | null,"booking_id"?: string | null,"keep_time"?: boolean,"kind"?: string | null,"fixed_time"?: boolean,"travel_mode"?: string | null,"travel_minutes"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "itinerary_items_day_id_fkey"
      columns: ["day_id"]
isOneToOne: false
      referencedRelation: "itinerary_days"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "itinerary_items_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"memories": {
                  Row: {
                    "body": string | null,"city_id": string | null,"created_at": string,"date": string,"id": string,"itinerary_day_id": string | null,"mood": string | null,"place_id": string | null,"tags": (string)[],"title": string | null,"trip_country_id": string | null,"trip_id": string,"user_id": string,"memory_type"?: string | null,"favorite"?: boolean,"is_private"?: boolean,"weather"?: Json | null,"cover_photo_id"?: string | null,"is_draft"?: boolean,"exclude_from_recap"?: boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"city_id"?: string | null,"created_at"?: string,"date"?: string,"id"?: string,"itinerary_day_id"?: string | null,"mood"?: string | null,"place_id"?: string | null,"tags"?: (string)[],"title"?: string | null,"trip_country_id"?: string | null,"trip_id": string,"user_id"?: string,"memory_type"?: string | null,"favorite"?: boolean,"is_private"?: boolean,"weather"?: Json | null,"cover_photo_id"?: string | null,"is_draft"?: boolean,"exclude_from_recap"?: boolean
                  }
                  Update: {
                    "body"?: string | null,"city_id"?: string | null,"created_at"?: string,"date"?: string,"id"?: string,"itinerary_day_id"?: string | null,"mood"?: string | null,"place_id"?: string | null,"tags"?: (string)[],"title"?: string | null,"trip_country_id"?: string | null,"trip_id"?: string,"user_id"?: string,"memory_type"?: string | null,"favorite"?: boolean,"is_private"?: boolean,"weather"?: Json | null,"cover_photo_id"?: string | null,"is_draft"?: boolean,"exclude_from_recap"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "memories_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memories_itinerary_day_id_fkey"
      columns: ["itinerary_day_id"]
isOneToOne: false
      referencedRelation: "itinerary_days"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memories_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memories_trip_country_id_fkey"
      columns: ["trip_country_id"]
isOneToOne: false
      referencedRelation: "trip_countries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memories_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"packing_items": {
                  Row: {
                    "category": string,"created_at": string,"id": string,"label": string,"order_index": number,"packed": boolean,"trip_id": string,"user_id": string,"quantity"?: number,"note"?: string | null,"to_buy"?: boolean,"bag_id"?: string | null,"weight_g"?: number | null,"booking_id"?: string | null,"document_id"?: string | null,"leave_behind"?: boolean,"return_packed"?: boolean,"updated_at"?: string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"created_at"?: string,"id"?: string,"label": string,"order_index"?: number,"packed"?: boolean,"trip_id": string,"user_id"?: string,"quantity"?: number,"note"?: string | null,"to_buy"?: boolean,"bag_id"?: string | null,"weight_g"?: number | null,"booking_id"?: string | null,"document_id"?: string | null,"leave_behind"?: boolean,"return_packed"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"id"?: string,"label"?: string,"order_index"?: number,"packed"?: boolean,"trip_id"?: string,"user_id"?: string,"quantity"?: number,"note"?: string | null,"to_buy"?: boolean,"bag_id"?: string | null,"weight_g"?: number | null,"booking_id"?: string | null,"document_id"?: string | null,"leave_behind"?: boolean,"return_packed"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "packing_items_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"packing_bags": {
                  Row: {
                    "booking_id": string | null,"created_at": string,"id": string,"kind": string,"limit_kg": number | null,"name": string,"order_index": number,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"limit_kg"?: number | null,"name": string,"order_index"?: number,"trip_id": string,"user_id"?: string
                  }
                  Update: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"limit_kg"?: number | null,"name"?: string,"order_index"?: number,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "packing_bags_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"packing_templates": {
                  Row: {
                    "created_at": string,"id": string,"items": NonNullable<Json>,"name": string,"user_id": string,"conditions"?: Json
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"items"?: NonNullable<Json>,"name": string,"user_id"?: string,"conditions"?: Json
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"items"?: NonNullable<Json>,"name"?: string,"user_id"?: string,"conditions"?: Json
                  }
                  Relationships: [
                    
                  ]
                },"enrichment_usage": {
                  Row: {
                    "calls": number,"hour": string,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"hour": string,"provider": string
                  }
                  Update: {
                    "calls"?: number,"hour"?: string,"provider"?: string
                  }
                  Relationships: [
                    
                  ]
                },"photos": {
                  Row: {
                    "memory_id": string | null,"attribution": string | null,"caption": string | null,"created_at": string,"entity_id": string,"entity_type": string,"height": number | null,"id": string,"lat": number | null,"lng": number | null,"order_index": number,"path": string,"source": string,"taken_at": string | null,"thumb_path": string | null,"user_id": string,"width": number | null,"use_own_date"?: boolean,"use_own_place"?: boolean,"medium_path"?: string | null,"optimized_at"?: string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "memory_id"?: string | null,"attribution"?: string | null,"caption"?: string | null,"created_at"?: string,"entity_id": string,"entity_type": string,"height"?: number | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"order_index"?: number,"path": string,"source"?: string,"taken_at"?: string | null,"thumb_path"?: string | null,"user_id"?: string,"width"?: number | null,"use_own_date"?: boolean,"use_own_place"?: boolean,"medium_path"?: string | null,"optimized_at"?: string | null
                  }
                  Update: {
                    "memory_id"?: string | null,"attribution"?: string | null,"caption"?: string | null,"created_at"?: string,"entity_id"?: string,"entity_type"?: string,"height"?: number | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"order_index"?: number,"path"?: string,"source"?: string,"taken_at"?: string | null,"thumb_path"?: string | null,"user_id"?: string,"width"?: number | null,"use_own_date"?: boolean,"use_own_place"?: boolean,"medium_path"?: string | null,"optimized_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"places": {
                  Row: {
                    "address": string | null,"category": string,"city_id": string,"cost_currency": string | null,"cost_estimate": number | null,"cover_path": string | null,"created_at": string,"id": string,"lat": number | null,"lng": number | null,"name": string,"notes": string | null,"opening_hours": string | null,"rating": number | null,"status": string,"url": string | null,"user_id": string,"geocode_attempts": number,"geocode_error": string | null,"geocode_status": string | null,"geocoded_at": string | null,"cover_attempts": number,"cover_checked_at": string | null,"cover_error": string | null,"cover_status": string | null,"must_see"?: boolean,"visit_minutes"?: number | null,"ticket_needed"?: boolean,"ticket_price"?: number | null,"ticket_booked"?: boolean,"ticket_url"?: string | null,"ticket_booking_id"?: string | null,"phone"?: string | null,"source"?: string | null,"local_address"?: string | null,"local_translit"?: string | null,"source_url"?: string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"category"?: string,"city_id": string,"cost_currency"?: string | null,"cost_estimate"?: number | null,"cover_path"?: string | null,"created_at"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name": string,"notes"?: string | null,"opening_hours"?: string | null,"rating"?: number | null,"status"?: string,"url"?: string | null,"user_id"?: string,"geocode_attempts"?: number,"geocode_error"?: string | null,"geocode_status"?: string | null,"geocoded_at"?: string | null,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null,"must_see"?: boolean,"visit_minutes"?: number | null,"ticket_needed"?: boolean,"ticket_price"?: number | null,"ticket_booked"?: boolean,"ticket_url"?: string | null,"ticket_booking_id"?: string | null,"phone"?: string | null,"source"?: string | null,"local_address"?: string | null,"local_translit"?: string | null,"source_url"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"category"?: string,"city_id"?: string,"cost_currency"?: string | null,"cost_estimate"?: number | null,"cover_path"?: string | null,"created_at"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name"?: string,"notes"?: string | null,"opening_hours"?: string | null,"rating"?: number | null,"status"?: string,"url"?: string | null,"user_id"?: string,"geocode_attempts"?: number,"geocode_error"?: string | null,"geocode_status"?: string | null,"geocoded_at"?: string | null,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null,"must_see"?: boolean,"visit_minutes"?: number | null,"ticket_needed"?: boolean,"ticket_price"?: number | null,"ticket_booked"?: boolean,"ticket_url"?: string | null,"ticket_booking_id"?: string | null,"phone"?: string | null,"source"?: string | null,"local_address"?: string | null,"local_translit"?: string | null,"source_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "places_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {"exchange_margin"?: number,"prefs"?: Json,"last_backup_at"?: string | null,
                    "base_currency": string,"birth_date"?: string | null,"visa_suggestions"?: boolean,"created_at": string,"display_name": string | null,"home_city": string | null,"home_lat": number | null,"home_lng": number | null,"home_timezone": string | null,"lock_timeout_minutes": number,"passport_country": string | null,"theme": string,"locale"?: string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {"exchange_margin"?: number,"prefs"?: Json,"last_backup_at"?: string | null,
                    "base_currency"?: string,"birth_date"?: string | null,"visa_suggestions"?: boolean,"created_at"?: string,"display_name"?: string | null,"home_city"?: string | null,"home_lat"?: number | null,"home_lng"?: number | null,"home_timezone"?: string | null,"lock_timeout_minutes"?: number,"passport_country"?: string | null,"theme"?: string,"locale"?: string | null,"user_id"?: string
                  }
                  Update: {"exchange_margin"?: number,"prefs"?: Json,"last_backup_at"?: string | null,
                    "base_currency"?: string,"birth_date"?: string | null,"visa_suggestions"?: boolean,"created_at"?: string,"display_name"?: string | null,"home_city"?: string | null,"home_lat"?: number | null,"home_lng"?: number | null,"home_timezone"?: string | null,"lock_timeout_minutes"?: number,"passport_country"?: string | null,"theme"?: string,"locale"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shares": {
                  Row: {
                    "config": NonNullable<Json>,"created_at": string,"expires_at": string | null,"id": string,"kind": string,"last_viewed_at": string | null,"revoked_at": string | null,"target_id": string | null,"token": string,"user_id": string,"view_count": number,"year": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"kind": string,"last_viewed_at"?: string | null,"revoked_at"?: string | null,"target_id"?: string | null,"token": string,"user_id"?: string,"view_count"?: number,"year"?: number | null
                  }
                  Update: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"kind"?: string,"last_viewed_at"?: string | null,"revoked_at"?: string | null,"target_id"?: string | null,"token"?: string,"user_id"?: string,"view_count"?: number,"year"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"trip_countries": {
                  Row: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,
                    "arrive_date": string | null,"budget": number | null,"country_code": string,"cover_path": string | null,"created_at": string,"depart_date": string | null,"id": string,"notes": string | null,"order_index": number,"status": string,"transport_mode": string | null,"transport_note": string | null,"trip_id": string,"user_id": string,"cover_attempts": number,"cover_checked_at": string | null,"cover_error": string | null,"cover_status": string | null
                  }
                  ComputedFields: never
                  Insert: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,
                    "arrive_date"?: string | null,"budget"?: number | null,"country_code": string,"cover_path"?: string | null,"created_at"?: string,"depart_date"?: string | null,"id"?: string,"notes"?: string | null,"order_index"?: number,"status"?: string,"transport_mode"?: string | null,"transport_note"?: string | null,"trip_id": string,"user_id"?: string,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null
                  }
                  Update: {"transport_from"?: string | null,"transport_to"?: string | null,"transport_carrier"?: string | null,"transport_number"?: string | null,"transport_depart_date"?: string | null,"transport_depart_time"?: string | null,"transport_arrive_time"?: string | null,"transport_price"?: number | null,"transport_booked"?: boolean,"transport_booking_id"?: string | null,
                    "arrive_date"?: string | null,"budget"?: number | null,"country_code"?: string,"cover_path"?: string | null,"created_at"?: string,"depart_date"?: string | null,"id"?: string,"notes"?: string | null,"order_index"?: number,"status"?: string,"transport_mode"?: string | null,"transport_note"?: string | null,"trip_id"?: string,"user_id"?: string,"cover_attempts"?: number,"cover_checked_at"?: string | null,"cover_error"?: string | null,"cover_status"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_countries_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trips": {
                  Row: {"transit_cap"?: number | null,"category_limits"?: Json,
                    "packing_prefs"?: Json,"archived_at"?: string | null,"countdown_done": string[],"cover_path": string | null,"created_at": string,"description": string | null,"end_date": string | null,"id": string,"is_sample": boolean,"start_date": string | null,"status": string,"title": string,"total_budget": number | null,"travellers"?: number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {"transit_cap"?: number | null,"category_limits"?: Json,
                    "packing_prefs"?: Json,"archived_at"?: string | null,"countdown_done"?: string[],"cover_path"?: string | null,"created_at"?: string,"description"?: string | null,"end_date"?: string | null,"id"?: string,"is_sample"?: boolean,"start_date"?: string | null,"status"?: string,"title": string,"total_budget"?: number | null,"travellers"?: number | null,"user_id"?: string
                  }
                  Update: {"transit_cap"?: number | null,"category_limits"?: Json,
                    "packing_prefs"?: Json,"archived_at"?: string | null,"countdown_done"?: string[],"cover_path"?: string | null,"created_at"?: string,"description"?: string | null,"end_date"?: string | null,"id"?: string,"is_sample"?: boolean,"start_date"?: string | null,"status"?: string,"title"?: string,"total_budget"?: number | null,"travellers"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"vault_secrets": {
                  Row: {
                    "created_at": string,"pin_failed_attempts": number,"pin_hash": string | null,"pin_length": number | null,"pin_locked_until": string | null,"pin_salt": string | null,"unlock_token_hash": string | null,"unlock_until": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"pin_failed_attempts"?: number,"pin_hash"?: string | null,"pin_length"?: number | null,"pin_locked_until"?: string | null,"pin_salt"?: string | null,"unlock_token_hash"?: string | null,"unlock_until"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"pin_failed_attempts"?: number,"pin_hash"?: string | null,"pin_length"?: number | null,"pin_locked_until"?: string | null,"pin_salt"?: string | null,"unlock_token_hash"?: string | null,"unlock_until"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "atlas_sessions":
{ Args: Record<PropertyKey, never>; Returns: { id: string; created_at: string; last_active_at: string; user_agent: string | null; current: boolean }[]
                           },
"atlas_session_end":
{ Args: { "p_id": string }; Returns: undefined
                           },
"atlas_storage_files":
{ Args: Record<PropertyKey, never>; Returns: { bucket: string; name: string; size: number; created_at: string }[]
                           },
"atlas_emergency_claim":
{ Args: { "p_id": string }; Returns: boolean
                           },
"atlas_emergency_success":
{ Args: { "p_id": string,"p_session_hash": string,"p_minutes": number }; Returns: undefined
                           },
"atlas_apply_date_shift":
{ Args: { "p_changes": Json,"p_days": number,"p_label": string,"p_trip_id": string }; Returns: string
                           },
"enrichment_bump":
{ Args: { "p_calls": number,"p_hour": string,"p_provider": string }; Returns: number
                           },
"atlas_undo_date_shift":
{ Args: { "p_id": string }; Returns: Json
                           },
"atlas_document_open":
{ Args: { "p_path": string }; Returns: boolean
                           },
"atlas_mfa_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"atlas_pin_check":
{ Args: { "p_hash": string,"p_token_hash": string }; Returns: {
              "attempts_left": number,"locked_until": string | null,"ok": boolean
            }[]
                           },
"atlas_pin_set":
{ Args: { "p_hash": string | null,"p_length": number | null,"p_salt": string | null }; Returns: undefined
                           },
"atlas_vault_lock":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"atlas_vault_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "has_pin": boolean,"locked_until": string | null,"pin_length": number | null,"pin_salt": string | null
            }[]
                           },
"atlas_vault_touch":
{ Args: { "p_token_hash": string }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
