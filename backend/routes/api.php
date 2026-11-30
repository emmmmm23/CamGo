<?php

use Illuminate\Support\Facades\Route;

// Served at /api/health: the api group adds the /api prefix and skips session/cookie middleware.
Route::get('/health', function () {
    return response()->json(['status' => 'ok', 'service' => 'capturo-backend']);
});
