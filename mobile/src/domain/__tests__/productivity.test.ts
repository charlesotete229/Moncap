import assert from 'node:assert/strict';
import test from 'node:test';
import { computeProductivityStats, validateDateRangeAndDuration } from '../productivity.ts';

test('RM-11 & RM-12: weighted rate excludes postponed tasks from denominator', () => {
  const stats = computeProductivityStats([
    { statut_evalue: 'terminee' },
    { statut_evalue: 'terminee' },
    { statut_evalue: 'partiellement_realisee' },
    { statut_evalue: 'non_realisee' },
    { statut_evalue: 'reportee' },
  ]);

  assert.equal(stats.totalEvaluees, 5);
  assert.equal(stats.reportees, 1);
  assert.equal(stats.tauxRealisationPondere, 62.5);
  assert.equal(stats.tauxReport, 20);
});

test('validateDateRangeAndDuration enforces title, dates and positive duration', () => {
  const errors = validateDateRangeAndDuration({
    titre: '   ',
    dateDebut: '2026-11-26',
    dateFin: '2026-11-25',
    dureeEstimee: 0,
  });

  assert.equal(errors.length, 3);
});
