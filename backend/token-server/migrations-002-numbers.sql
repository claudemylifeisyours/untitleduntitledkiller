-- every copy gets a number: older copies of unlimited releases are numbered in the order they were made
UPDATE tokens SET no = (SELECT COUNT(*) FROM tokens t2 WHERE t2.release = tokens.release AND (t2.minted < tokens.minted OR (t2.minted = tokens.minted AND t2.id <= tokens.id))) WHERE no IS NULL;
