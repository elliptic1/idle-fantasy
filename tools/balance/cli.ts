// Supply a JSON config (or a previous report) on disk. Output always includes the input for replays.
import { readFileSync } from 'node:fs';
import { example } from './config';
import { simulate } from './engine';

const file = process.argv[2];
const input = file ? JSON.parse(readFileSync(file, 'utf8')) : example;
console.log(JSON.stringify(simulate(input.config ?? input), null, 2));
