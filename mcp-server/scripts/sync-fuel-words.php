<?php

// Слова для топлива из config/fuel-aliases.php сайта → src/fuel-words.ts. Запуск: php scripts/sync-fuel-words.php
$aliases = require __DIR__.'/../../config/fuel-aliases.php';
$words = [];
foreach ($aliases['words'] as $kind => $list) {
    foreach ($list as $word) {
        $words[$word] ??= $kind;
    }
}
$json = fn (array $v): string => json_encode($v, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
file_put_contents(__DIR__.'/../src/fuel-words.ts', "// Generated from the website config by scripts/sync-fuel-words.php. Do not edit by hand.\n\n"
    ."/** Everyday fuel words (lower case, no accents) and the price key they mean. */\n"
    .'export const FUEL_WORDS: Record<string, string> = '.$json($words).";\n\n"
    ."/** Words whose meaning depends on the country: «nafta» is petrol in Argentina and diesel in the Czech Republic. */\n"
    .'export const FUEL_WORDS_BY_COUNTRY: Record<string, Record<string, string>> = '.$json($aliases['countries']).";\n");
