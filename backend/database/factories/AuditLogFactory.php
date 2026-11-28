<?php

namespace Database\Factories;

use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AuditLog>
 */
class AuditLogFactory extends Factory
{
    public function definition(): array
    {
        return [
            'actor_role' => 'ADMIN',
            'action' => 'package.updated',
            'subject_type' => 'package',
            'subject_id' => 1,
        ];
    }
}
