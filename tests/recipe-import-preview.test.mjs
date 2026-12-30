import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewRecipeImportCatalog, summarizeRecipeImportIssues } from '../src/lib/recipe-import-preview.ts';

function catalog() {
  const source = {
    id: 'SRC-1', title: 'Referência de teste', publisher: 'Editora teste',
    url: 'https://example.test/recipe', reference_type: 'receita',
    consulted_on: '2026-12-26', usage: 'Revisar atribuição.',
  };
  return {
    catalog: 'Catálogo de teste',
    schema_version: '1.0',
    language: 'pt-BR',
    created_on: '2026-12-26',
    recipe_count: 1,
    publication_note: 'Rascunhos para revisão.',
    import_guidance: {},
    sources: [source],
    recipes: [{
      external_id: 'SC-R001',
      slug: 'receita-teste',
      title: 'Receita de teste',
      language: 'pt-BR',
      category: 'Teste',
      cuisine: 'Brasil',
      original_servings: 2,
      yield_unit: 'porções',
      estimated_total_minutes: 15,
      time_note: null,
      difficulty: 'Fácil',
      ingredients: [{
        ingredient_key: 'teste',
        name: 'Ingrediente de teste',
        quantity: 1,
        unit: 'g',
        quantity_text: null,
        optional: false,
        purchase_default: true,
        requires_quantity_confirmation: false,
        scaling_rule: 'linear',
        note: null,
        sort_order: 1,
      }],
      steps: [{ step_number: 1, instruction: 'Preparar o ingrediente de teste.' }],
      reference_ids: [source.id],
      reference_urls: [source.url],
      provenance: 'Revisar antes da publicação.',
      status: 'draft',
      verification_status: 'pending_culinary_review',
      image_url: null,
      import_note: null,
    }],
  };
}

test('recipe import preview parses the backend catalog-1.0 contract', () => {
  const preview = previewRecipeImportCatalog(JSON.stringify(catalog()));
  assert.equal(preview.catalog?.recipes.length, 1);
  assert.equal(preview.catalog?.schema_version, '1.0');
  assert.equal(summarizeRecipeImportIssues(preview.issues).errors, 0);
  assert.equal(summarizeRecipeImportIssues(preview.issues).reviews, 0);
});

test('recipe import preview reports malformed JSON and unsupported v2 payloads', () => {
  assert.equal(previewRecipeImportCatalog('{').catalog, null);
  const wrongContract = previewRecipeImportCatalog(JSON.stringify({ schema_version: 2, recipes: [] }));
  assert.equal(wrongContract.catalog, null);
  assert.equal(wrongContract.issues[0].kind, 'error');
});

test('recipe import preview points to field, reference, and unit mismatches', () => {
  const input = catalog();
  input.recipes[0].status = 'published';
  input.recipes[0].reference_urls = ['ftp://invalid.example'];
  input.recipes[0].ingredients[0].unit = 'invalid_unit';
  const preview = previewRecipeImportCatalog(JSON.stringify(input));
  assert.ok(preview.issues.some(item => item.kind === 'error' && item.path === '/recipes/0/status'));
  assert.ok(preview.issues.some(item => item.kind === 'error' && item.path === '/recipes/0/reference_urls/0'));
  assert.ok(preview.issues.some(item => item.kind === 'error' && item.path === '/recipes/0/ingredients/0/unit'));
  assert.ok(summarizeRecipeImportIssues(preview.issues).errors >= 2);
});

test('recipe import preview flags inconsistent reference mapping and file duplicates', () => {
  const input = catalog();
  input.recipes[0].reference_urls[0] = 'https://example.test/other';
  input.recipes.push({ ...input.recipes[0], external_id: 'SC-R002' });
  input.recipe_count = 2;
  const preview = previewRecipeImportCatalog(JSON.stringify(input));
  assert.ok(preview.issues.some(item => item.kind === 'error' && /URL não corresponde/.test(item.message)));
  assert.ok(preview.issues.some(item => item.kind === 'review' && /duplicata dentro do arquivo/.test(item.message)));
});

test('recipe import preview marks null quantities and units for review but does not auto-publish', () => {
  const input = catalog();
  input.recipes[0].ingredients[0] = {
    ...input.recipes[0].ingredients[0],
    quantity: null,
    unit: null,
    quantity_text: 'a gosto',
    purchase_default: false,
    requires_quantity_confirmation: true,
    scaling_rule: 'to_taste',
  };
  const preview = previewRecipeImportCatalog(JSON.stringify(input));
  assert.ok(preview.issues.some(item => item.kind === 'review' && item.path.endsWith('/quantity')));
  assert.ok(preview.issues.some(item => item.kind === 'review' && item.path.endsWith('/unit')));
  assert.equal(preview.catalog?.recipes[0].status, 'draft');
  assert.equal(preview.catalog?.recipes[0].verification_status, 'pending_culinary_review');
});
