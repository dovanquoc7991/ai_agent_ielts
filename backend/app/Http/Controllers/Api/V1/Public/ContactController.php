<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StoreContactMessageRequest;
use App\Mail\ContactMessageReceived;
use App\Models\ContactMessage;
use App\Models\WebsiteSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class ContactController extends Controller
{
    public function store(StoreContactMessageRequest $request): JsonResponse
    {
        $response = response()->json(['message' => 'Thank you. Your message has been received.'], 201);

        // Honeypot: bots get an identical success response, nothing is stored.
        if (filled($request->input('website'))) {
            return $response;
        }

        $v = $request->validated();
        $contact = ContactMessage::create([
            'user_id' => $request->user()?->getAuthIdentifier(),
            'name' => $v['name'],
            'email' => $v['email'],
            'phone' => $v['phone'] ?? null,
            'subject' => $v['subject'] ?? '',
            'message' => $v['message'],
            'ip_address' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 255) ?: null,
        ]);

        $to = config('site.support_address') ?: (WebsiteSetting::publicMap()['contact_email'] ?? null);
        if (is_string($to) && filter_var($to, FILTER_VALIDATE_EMAIL)) {
            Mail::to($to)->queue(new ContactMessageReceived($contact));
        } else {
            Log::info('Contact message stored; no support address configured, notification skipped.', ['contact_message_id' => $contact->id]);
        }

        return $response;
    }
}
