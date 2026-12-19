<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class ImageUploadController extends Controller
{
    public function upload(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|image|mimes:jpeg,png,jpg,gif,webp|max:5120', // Max 5MB
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => $validator->errors()->first()], 400);
        }

        if ($request->file('file')->isValid()) {
            $file = $request->file('file');
            $filename = time() . '_' . preg_replace("/[^a-zA-Z0-9\._-]/", "", $file->getClientOriginalName());
            $dir = public_path('uploads/images');

            // Resize + convert to WebP (cards show images at ~230px, so 2-3MB PNGs are wasteful).
            $webpName = pathinfo($filename, PATHINFO_FILENAME) . '.webp';
            if (\App\Services\ImageOptimizer::toWebp($file->getRealPath(), $dir . DIRECTORY_SEPARATOR . $webpName)) {
                $filename = $webpName;
            } else {
                // Fallback (e.g. GIF or GD unavailable): keep the original file.
                $file->move($dir, $filename);
            }
            
            // Tạo URL truy cập
            $url = url('public/uploads/images/' . $filename);

            return response()->json([
                'message' => 'Image uploaded successfully',
                'url' => $url
            ]);
        }

        return response()->json(['message' => 'File upload failed'], 500);
    }
}