SELECT encounter_type_id INTO @epilepsyFollowup FROM encounter_type et WHERE uuid='74e06462-243e-4fad-8d7c-0bb3921322f1';
SELECT encounter_type_id INTO @epilepsyIntake FROM encounter_type et WHERE uuid='7336a05e-4bd1-4e52-81c1-207697afc868';

DROP TABLE IF EXISTS epilepsy_export;
CREATE TEMPORARY TABLE epilepsy_export (
patient_id int,
emr_id varchar(255),
encounter_id int,
encounter_datetime datetime,
encounter_location varchar(255),
date_entered date,
encounter_type varchar(255),
user_entered varchar(255),
encounter_provider varchar(255),
onset_date date,
general_seizure_type varchar(500),
disposition varchar(255),
medications varchar(500),
next_appointment date,
seizures_since_last_visit varchar(255),
seizure_count_past_month int,
support_type varchar(500),
index_asc int,
index_desc int
);


INSERT INTO epilepsy_export(patient_id,emr_id,encounter_id,encounter_datetime,encounter_type,encounter_location,date_entered,user_entered,encounter_provider)
SELECT
patient_id,
patient_identifier(patient_id, '0bc545e0-f401-11e4-b939-0800200c9a66'),
encounter_id,
encounter_datetime ,
encounter_type_name_from_id(encounter_type),
encounter_location_name(encounter_id),
date_created,
encounter_creator(encounter_id),
provider(encounter_id)
FROM encounter
WHERE encounter_type IN (@epilepsyIntake, @epilepsyFollowup)
AND DATE(encounter_datetime) >= @startDate AND DATE(encounter_datetime) <= @endDate
AND voided = 0;

-- onset date: top-level obs only, so the complication dates saved to the same concept
-- inside the complication obs groups are ignored; latest obs_datetime, then highest obs_id,
-- to match the DWH epilepsy_visits table (LIB-473)
UPDATE epilepsy_export s INNER JOIN obs o
ON o.obs_id =
   (SELECT o2.obs_id FROM obs o2
    WHERE o2.encounter_id = s.encounter_id
    AND o2.concept_id = concept_from_mapping('PIH','7538')
    AND o2.obs_group_id IS NULL
    AND o2.voided = 0
    ORDER BY o2.obs_datetime DESC, o2.obs_id DESC LIMIT 1)
SET onset_date= CAST(o.value_datetime AS date);


-- general_seizure_type
UPDATE epilepsy_export s
SET general_seizure_type =(
SELECT group_concat(distinct value_coded_name(o.obs_id,'en') separator ' | ')
FROM obs o
WHERE o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','12400')
AND o.voided =0
);

-- disposition
UPDATE epilepsy_export s INNER JOIN obs o
ON o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','8620')
AND o.voided =0
SET disposition= value_coded_name(o.obs_id,'en');

-- next appointment date
UPDATE epilepsy_export s INNER JOIN obs o
ON o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','5096')
AND o.voided =0
SET next_appointment= CAST(value_datetime AS date);


-- medications
UPDATE epilepsy_export s
SET medications =(
SELECT group_concat(distinct drugName(o.value_drug) separator ' | ')
FROM obs o
WHERE o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','10634')
AND o.voided =0
);

-- seizures since last visit (LIB-470)
UPDATE epilepsy_export s INNER JOIN obs o
ON o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','14680')
AND o.voided =0
SET seizures_since_last_visit= value_coded_name(o.obs_id,'en');

-- number of seizures in the past month (LIB-470)
UPDATE epilepsy_export s INNER JOIN obs o
ON o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','Number of seizures in the past month')
AND o.voided =0
SET seizure_count_past_month= o.value_numeric;

-- patient support type (LIB-470)
UPDATE epilepsy_export s
SET support_type =(
SELECT group_concat(distinct value_coded_name(o.obs_id,'en') separator ' | ')
FROM obs o
WHERE o.encounter_id =s.encounter_id
AND o.concept_id = concept_from_mapping('PIH','2156')
AND o.voided =0
);

DROP TEMPORARY TABLE IF EXISTS temp_encounter_index_asc;
CREATE TEMPORARY TABLE temp_encounter_index_asc
(
    SELECT
            patient_id,
            encounter_id,
            encounter_datetime,
            index_asc
FROM (SELECT
            @r:= IF(@u = patient_id, @r + 1,1) index_asc,
            patient_id,
            encounter_datetime,
            encounter_id,
            @u:= patient_id
      FROM epilepsy_export,
                    (SELECT @r:= 1) AS r,
                    (SELECT @u:= 0) AS u
            ORDER BY patient_id ASC, encounter_datetime ASC, encounter_id ASC
        ) index_asc );

UPDATE epilepsy_export t
INNER JOIN temp_encounter_index_asc tsia ON tsia.patient_id = t.patient_id AND tsia.encounter_id = t.encounter_id
SET t.index_asc = tsia.index_asc;

DROP TEMPORARY TABLE IF EXISTS temp_encounter_index_desc;
CREATE TEMPORARY TABLE temp_encounter_index_desc
(
    SELECT
            patient_id,
            encounter_id,
            encounter_datetime,
            index_desc
FROM (SELECT
            @r:= IF(@u = patient_id, @r + 1,1) index_desc,
            patient_id,
            encounter_datetime,
            encounter_id,
            @u:= patient_id
      FROM epilepsy_export,
                    (SELECT @r:= 1) AS r,
                    (SELECT @u:= 0) AS u
            ORDER BY patient_id ASC, encounter_datetime DESC, encounter_id DESC
        ) index_desc );

UPDATE epilepsy_export t
INNER JOIN temp_encounter_index_desc tsia ON tsia.patient_id = t.patient_id AND tsia.encounter_id = t.encounter_id
SET t.index_desc = tsia.index_desc;

SELECT
emr_id,
encounter_id ,
encounter_type,
CAST(encounter_datetime AS date) encounter_date,
encounter_provider AS provider_name,
encounter_location,
onset_date ,
general_seizure_type,
seizures_since_last_visit,
seizure_count_past_month,
support_type,
medications,
disposition,
next_appointment AS next_appointment_date ,
date_entered,
user_entered,
index_asc ,
index_desc
FROM epilepsy_export;
