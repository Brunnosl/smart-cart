import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 }, locale: 'pt-BR', deviceScaleFactor: 1 });
  await page.goto('http://127.0.0.1:5173/mobile-preview.html');
  const app = page.frameLocator('#app');
  await app.getByPlaceholder('Adicionar item...').fill('Arroz integral');
  await app.getByRole('button', { name: 'Adicionar à lista' }).click();
  await app.getByRole('button', { name: /Ir para o mercado/ }).click();
  await app.getByPlaceholder('R$', { exact: true }).nth(1).fill('24,90');
  for (const [name, price] of [['Leite', '5,49'], ['Banana', '7,90'], ['Café', '18,90']]) {
    await app.getByPlaceholder('Adicionar item...').fill(name);
    await app.getByPlaceholder('R$', { exact: true }).first().fill(price);
    await app.getByRole('button', { name: 'Adicionar à lista' }).click();
  }
  await app.getByRole('button', { name: /Voltar à pré-lista/ }).click();
  await app.getByRole('button', { name: 'Definir orçamento' }).click();
  await app.getByPlaceholder('R$ 0,00').fill('150');
  await app.getByRole('button', { name: 'OK', exact: true }).click();
  await app.getByRole('heading', { name: 'Minha lista', exact: true }).click();
  await page.frames().find(frame => frame !== page.mainFrame()).evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'artifacts/preview-smart-cart.png', fullPage: true });
  await page.locator('.phone-space').screenshot({ path: 'artifacts/smart-cart-iphone.png' });
  await page.getByRole('button', { name: 'Android', exact: true }).click();
  await page.locator('.phone-space').screenshot({ path: 'artifacts/smart-cart-android.png' });
  console.log('Prévia capturada com itens de exemplo em uma sessão isolada.');
} finally {
  await browser.close();
}
