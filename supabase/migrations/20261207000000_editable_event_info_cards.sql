alter table public.events
  add column if not exists info_cards jsonb not null default
  '[
    {
      "title": "ROLES & ETIQUETTE",
      "items": [
        "Adults 18+ only",
        "Consent is required for every interaction",
        "Respect boundaries and privacy",
        "No pressure; participation is your choice"
      ]
    },
    {
      "title": "ENTRY & LOCATION",
      "items": [
        "Event gate fee included",
        "Event location: {location}",
        "{hotel_details}",
        "Adults 18+ only"
      ]
    },
    {
      "title": "WHAT TO EXPECT",
      "items": [
        "A hosted welcome from Sandra",
        "Live entertainment and music",
        "Time to meet, dance and celebrate",
        "Respect, consent and privacy"
      ]
    }
  ]'::jsonb;
