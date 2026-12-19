<?php

namespace App\Http\Controllers;

use App\Models\FullTestBackgroundImage;
use Illuminate\Http\Request;

class FullTestBackgroundImageController extends Controller
{
    private function authorizeAdmin(Request $request): ?\Illuminate\Http\JsonResponse
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        return null;
    }

    public function index(Request $request)
    {
        if ($response = $this->authorizeAdmin($request)) {
            return $response;
        }

        $images = FullTestBackgroundImage::query()
            ->latest()
            ->get(['id', 'name', 'url', 'created_at']);

        return response()->json([
            'images' => $images,
        ]);
    }

    public function store(Request $request)
    {
        if ($response = $this->authorizeAdmin($request)) {
            return $response;
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'url' => ['required', 'string', 'max:2048'],
        ]);

        $image = FullTestBackgroundImage::create([
            'name' => trim($validated['name']),
            'url' => trim($validated['url']),
        ]);

        return response()->json([
            'message' => 'Background image added successfully.',
            'image' => $image,
        ], 201);
    }

    public function destroy(Request $request, int $id)
    {
        if ($response = $this->authorizeAdmin($request)) {
            return $response;
        }

        $image = FullTestBackgroundImage::find($id);

        if (!$image) {
            return response()->json(['message' => 'Image not found.'], 404);
        }

        $image->delete();

        return response()->json([
            'message' => 'Background image deleted successfully.',
        ]);
    }
}
