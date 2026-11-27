<?php

declare(strict_types=1);

namespace App\Api;

final readonly class CreateBookRequest
{
    public function __construct(public string $isbn, public string $title)
    {
    }
}
