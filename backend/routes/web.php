<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'name' => 'Capturo',
        'service' => 'backend',
        'frontend' => config('app.frontend_url'),
    ]);
});

Route::get('/api/health', function () {
    return response()->json(['status' => 'ok', 'service' => 'capturo-backend']);
});
