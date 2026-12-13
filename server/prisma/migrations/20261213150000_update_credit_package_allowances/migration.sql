-- Synchronize the stored catalog with the server catalog. Purchases and wallets keep their original grants.
UPDATE "CreditPack" SET "creditsAmount" = 1000, "price" = 190 WHERE "key" = 'credit_start';
UPDATE "CreditPack" SET "creditsAmount" = 4200, "price" = 690 WHERE "key" = 'credit_pro';
UPDATE "CreditPack" SET "creditsAmount" = 10500, "price" = 1490 WHERE "key" = 'credit_max';
