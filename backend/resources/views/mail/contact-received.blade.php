New contact message #{{ $contact->id }}
From: {{ $contact->name }} <{{ $contact->email }}>
Subject: {{ $contact->subject !== '' ? $contact->subject : '(none)' }}

{{ $contact->message }}
