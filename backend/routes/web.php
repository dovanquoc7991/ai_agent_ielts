<?php

use Illuminate\Support\Facades\Route;

Route::get('/sitemap.xml', [\App\Http\Controllers\Api\V1\Public\SitemapController::class, 'xml']);

Route::get('/', function () {
    return view('welcome');
});
