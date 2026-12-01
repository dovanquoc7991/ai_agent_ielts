New contact message #{{ $contact->id }}
From: {{ $contact->name }} <{{ $contact->email }}>
@if (filled($contact->phone))
Phone: {{ $contact->phone }}
@endif
Subject: {{ $contact->subject !== '' ? $contact->subject : '(none)' }}

{{ $contact->message }}
